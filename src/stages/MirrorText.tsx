import { useEffect, useRef, useState } from 'react';
import type { StagePlayerProps, StageEditorProps, MirrorTextContent } from '../types';
import { TextField, TextAreaField, StringListField } from '../components/ui';
import { Icon } from '../ui/icons';
import { Msg } from './Msg';
import './stages.css';
import './mirror-text.css';

function normalize(s: string): string {
  return s.trim().replace(/\s+/g, ' ');
}

export function Player({ content, api }: StagePlayerProps<MirrorTextContent>) {
  const [mirrorOn, setMirrorOn] = useState(false);
  const [camOn, setCamOn] = useState(false);
  const [camError, setCamError] = useState(false);
  const [answer, setAnswer] = useState('');
  const [message, setMessage] = useState<{ text: string; n: number } | null>(null);
  const [shakeAnswer, setShakeAnswer] = useState(false);
  const [solved, setSolved] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const finishedRef = useRef(false);
  const timersRef = useRef<number[]>([]);
  const aliveRef = useRef(true);

  const stopStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    const timers = timersRef.current;
    aliveRef.current = true;
    return () => { aliveRef.current = false; stopStream(); timers.forEach((t) => window.clearTimeout(t)); };
  }, []);

  const later = (fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
  };

  const toggleCamera = async () => {
    if (camOn) {
      stopStream();
      setCamOn(false);
      return;
    }
    setCamError(false);
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('unavailable');
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } });
      if (!aliveRef.current) { stream.getTracks().forEach((t) => t.stop()); return; } // the player left while the permission dialog was open
      streamRef.current = stream;
      setCamOn(true);
      // attach after render
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => undefined);
        }
      });
    } catch {
      setCamError(true);
      setCamOn(false);
    }
  };

  // keep video attached if element remounts
  useEffect(() => {
    if (camOn && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      void videoRef.current.play().catch(() => undefined);
    }
  }, [camOn]);

  const check = () => {
    if (solved) return;
    const input = normalize(answer);
    if (!input) return; // pressing the button by accident is not a wrong answer
    const pass = content.keywords.some((k) => {
      const kw = normalize(k);
      return kw.length > 0 && input.includes(kw);
    });
    if (pass) {
      api.feedback('good');
      setSolved(true);
      later(() => {
        if (!finishedRef.current) { finishedRef.current = true; api.finish(); }
      }, 900);
    } else {
      api.addPoints(-10);
      api.feedback('bad');
      setMessage((m) => ({
        n: (m?.n ?? 0) + 1,
        text: input === '' ? 'עוד לא כתבתם תשובה. מילה אחת מתוך המכתב מספיקה.'
          : mirrorOn || camOn ? 'עדיין לא. העתיקו מילה מהמכתב בדיוק כפי שהיא כתובה שם, בלי לשנות אותה.'
            : 'עדיין לא. פתחו את מראת הקסם וקראו שוב, המילה מסתתרת בתוך המכתב.',
      }));
      setShakeAnswer(true);
      later(() => setShakeAnswer(false), 500);
    }
  };

  return (
    <div className="st mirror-wrap">
      <div className="note">{content.instructions}</div>

      <div className={`mirror-aged${mirrorOn || solved ? ' is-open' : ''}`}>
        <div className="mirror-aged-title">{content.sourceTitle}</div>
        <div className="mirror-mirrored" aria-label="טקסט במראה">{content.cardText}</div>
      </div>

      {solved ? (
        <div className="st-win pop-in">
          <Icon name="check" />
          <h3>נכון, קראתם במראה!</h3>
          <p>{answer.trim()}</p>
        </div>
      ) : (
        <>
          <div className="mirror-tools">
            <button type="button" className={`btn ${mirrorOn ? 'btn-ghost' : 'btn-teal'}`} aria-pressed={mirrorOn} onClick={() => { setMirrorOn((v) => !v); setMessage(null); }}>
              <Icon name="eye" size={19} /> {mirrorOn ? 'סגירת המראה' : 'מראת קסם'}
            </button>
            <button type="button" className="btn btn-ghost" aria-pressed={camOn} onClick={() => { void toggleCamera(); }}>
              <Icon name="camera" size={19} /> {camOn ? 'סגירת מצלמה' : 'מצלמת מראה'}
            </button>
          </div>

          {camOn && (
            <div className="mirror-cam-wrap pop-in">
              <div className="mirror-handmirror"><video ref={videoRef} autoPlay playsInline muted /></div>
              <p className="muted">החזיקו את הפתק מול המצלמה, וכאן תראו אותו נכון.</p>
            </div>
          )}
          {camError && <Msg kind="info">המצלמה לא זמינה כאן. מראת הקסם עושה בדיוק אותו דבר.</Msg>}

          <form className={`mirror-ask${shakeAnswer ? ' shake' : ''}`} onSubmit={(e) => { e.preventDefault(); check(); }}>
            <h3>{content.question}</h3>
            <input
              className="mirror-answer-input"
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              placeholder="כתבו כאן את התשובה…"
              aria-label="תשובה"
              autoComplete="off"
              enterKeyHint="done"
            />
            {message ? <Msg kind="bad" n={message.n}>{message.text}</Msg> : null}
            <button type="submit" className="btn btn-coral btn-big">בדיקה</button>
          </form>
        </>
      )}
    </div>
  );
}

export function Editor({ content, onChange }: StageEditorProps<MirrorTextContent>) {
  return (
    <div>
      <TextField label="כותרת המקור (מי כתב?)" value={content.sourceTitle} onChange={(v) => onChange({ ...content, sourceTitle: v })} />
      <TextAreaField label="הטקסט שיוצג הפוך" value={content.cardText} onChange={(v) => onChange({ ...content, cardText: v })} />
      <TextField label="שאלה לשחקנים" value={content.question} onChange={(v) => onChange({ ...content, question: v })} />
      <StringListField label="מילות מפתח שמתקבלות בתשובה" values={content.keywords} onChange={(v) => onChange({ ...content, keywords: v })} />
    </div>
  );
}
