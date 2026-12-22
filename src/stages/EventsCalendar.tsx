import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { StagePlayerProps, StageEditorProps, EventsCalendarContent } from '../types';
import { StringListField } from '../components/ui';
import { Icon } from '../ui/icons';
import { Msg } from './Msg';
import './stages.css';
import './events-calendar.css';

interface NoteItem { text: string; isTrue: boolean; rot: number; bg: string; }

const ROTS = [-2.1, 1.6, -1.2, 2.2, -1.7, 1.3, -2.4, 1.9, -1.4, 2.0];
/* one stationery set: cream, straw and pale kraft */
const BGS = ['#FFF6DC', '#F8E7B8', '#FBEFD2', '#F3DDB0'];

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = a[i]; a[i] = a[j]; a[j] = tmp;
  }
  return a;
}

export function Player({ content, celebrantName, api }: StagePlayerProps<EventsCalendarContent>) {
  const finishedRef = useRef(false);
  const timersRef = useRef<number[]>([]);

  const [notes] = useState<NoteItem[]>(() =>
    shuffle([
      ...content.trueEvents.map((t) => ({ text: t, isTrue: true })),
      ...content.decoyEvents.map((t) => ({ text: t, isTrue: false })),
    ]).map((n, i) => ({ ...n, rot: ROTS[i % ROTS.length], bg: BGS[i % BGS.length] })),
  );
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [locked, setLocked] = useState<Set<string>>(new Set());
  const [shakeIds, setShakeIds] = useState<Set<string>>(new Set());
  const [wiggleId, setWiggleId] = useState<string | null>(null);
  /** already checked and found untrue: only marked, still selectable (the rules did not change) */
  const [wrongOnes, setWrongOnes] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState<{ text: string; kind: 'good' | 'bad' } | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => () => { timersRef.current.forEach((t) => window.clearTimeout(t)); }, []);
  const later = (fn: () => void, ms: number) => { timersRef.current.push(window.setTimeout(fn, ms)); };

  const totalTrue = content.trueEvents.length;
  const needed = totalTrue - locked.size;

  const finishOnce = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    api.finish();
  };

  const onNoteTap = (note: NoteItem) => {
    if (done || locked.has(note.text)) return;
    if (selected.has(note.text)) {
      const next = new Set(selected);
      next.delete(note.text);
      setSelected(next);
      return;
    }
    if (selected.size >= needed) {
      setWiggleId(note.text);
      later(() => setWiggleId(null), 1800);
      return;
    }
    const next = new Set(selected);
    next.add(note.text);
    setSelected(next);
  };

  const onConfirm = () => {
    if (done || selected.size !== needed) return;
    setWiggleId(null);
    const picks = notes.filter((n) => selected.has(n.text));
    const wrong = picks.filter((n) => !n.isTrue);
    const right = picks.filter((n) => n.isTrue);

    if (wrong.length > 0) {
      wrong.forEach(() => api.addPoints(-20));
      api.feedback('bad');
      setShakeIds(new Set(wrong.map((n) => n.text)));
      later(() => setShakeIds(new Set()), 500);
      setWrongOnes((prev) => new Set([...prev, ...wrong.map((n) => n.text)]));
      setMessage({
        kind: 'bad',
        text: `${right.length === 0 ? '' : right.length === 1 ? 'אירוע אחד נכון וננעל. ' : `${right.length} אירועים נכונים וננעלו. `}${wrong.length === 1 ? 'אחד שבחרתם לא קרה באמת, וסימנו אותו.' : `${wrong.length} שבחרתם לא קרו באמת, וסימנו אותם.`} בחרו במקומם משהו שנשמע מתאים לסיפור שלה.`,
      });
    } else if (right.length > 0) {
      api.feedback('good');
      setMessage({ text: 'כל הבחירות נכונות!', kind: 'good' });
    }

    const nextLocked = new Set(locked);
    right.forEach((n) => nextLocked.add(n.text));
    setLocked(nextLocked);
    setSelected(new Set());

    if (nextLocked.size >= totalTrue) {
      setDone(true);
      later(finishOnce, 800);
    }
  };

  return (
    <div className="st">
      <div className="note">{content.instructions}</div>

      <div className="ec-board" role="group" aria-label={`לוח האירועים של ${celebrantName}`}>
        {notes.map((note) => {
          const isLocked = locked.has(note.text);
          const isSelected = selected.has(note.text);
          const was = !isLocked && !isSelected && wrongOnes.has(note.text);
          return (
            <button
              type="button"
              key={note.text}
              aria-pressed={isSelected || isLocked}
              className={`ec-note${isSelected ? ' selected' : ''}${isLocked ? ' locked' : ''}${was ? ' was-wrong' : ''}${shakeIds.has(note.text) ? ' shake' : ''}${wiggleId === note.text ? ' wiggle' : ''}`}
              style={{ '--rot': `${note.rot}deg`, '--bg-note': note.bg } as CSSProperties}
              onClick={() => onNoteTap(note)}
            >
              <span className="ec-pin" aria-hidden="true" />
              <span>{note.text}</span>
              {isLocked ? <small><Icon name="check" size={15} /> קרה באמת</small> : was ? <small>לא קרה</small> : null}
            </button>
          );
        })}
      </div>

      {done ? (
        <div className="st-win ec-success pop-in"><Icon name="check" /><h3>כל האירועים האמיתיים נמצאו!</h3></div>
      ) : (
        <>
          {message ? <Msg kind={message.kind} n={wrongOnes.size + locked.size}>{message.text}</Msg> : null}
          <div className="ec-foot">
            <p className="ec-counter" role="status">{wiggleId !== null ? `אפשר לבחור ${needed}. בטלו אחד כדי להחליף.` : <>נבחרו <b>{selected.size}</b> מתוך {needed}{locked.size > 0 ? ` · ${locked.size} כבר נכונים` : ''}</>}</p>
            <button type="button" className="btn btn-coral btn-big" disabled={selected.size !== needed} onClick={onConfirm}>בדיקת הבחירה</button>
          </div>
        </>
      )}
    </div>
  );
}

export function Editor({ content, onChange }: StageEditorProps<EventsCalendarContent>) {
  return (
    <div>
      <StringListField label="אירועים אמיתיים (4)" values={content.trueEvents} onChange={(v) => onChange({ ...content, trueEvents: v })} placeholder="אירוע אמיתי…" />
      <StringListField label="אירועים מסיחים (4)" values={content.decoyEvents} onChange={(v) => onChange({ ...content, decoyEvents: v })} placeholder="אירוע מסיח…" />
    </div>
  );
}
