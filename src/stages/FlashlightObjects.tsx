import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, TouchEvent as ReactTouchEvent } from 'react';
import type { StagePlayerProps, StageEditorProps, FlashlightContent } from '../types';
import { PairsListField } from '../components/ui';
import { isWebGLAvailable } from '../lib/webgl';
import { Icon } from '../ui/icons';
import { Msg } from './Msg';
import './stages.css';
import './flashlight-objects.css';

const LazyFlashlightRoom3D = lazy(() => import('../three/FlashlightRoom3D'));

/** The lit circle is ~27% of the room width (radius); an object can be picked only well inside it. */
export const BEAM_RADIUS_FRAC = 0.27;
const PICK_FRAC = 0.7; // of the beam radius
const DARK_TAP_PENALTY = -10;
const DECOY_PENALTY = -20;
export const DARK_MSG = 'חשוך שם. גררו קודם את האור אל החפץ, ורק אז הקישו עליו.';
export const DECOY_MSG = 'זה לא אחד מהחפצים שלה, וסימנו אותו. חשבו מה היא באמת אוהבת, והאירו פינה אחרת.';

const TORCH_UNSUPPORTED_MSG = 'אין כאן גישה לפנס של הטלפון. ממשיכים עם הפנס שעל המסך.';

/** Deterministic spread positions (% of room), no overlaps. */
const POSITIONS = [
  { x: 13, y: 13 },
  { x: 44, y: 8 },
  { x: 76, y: 13 },
  { x: 90, y: 40 },
  { x: 60, y: 36 },
  { x: 26, y: 40 },
  { x: 12, y: 70 },
  { x: 42, y: 66 },
  { x: 72, y: 70 },
  { x: 90, y: 82 },
];

interface RoomObject { label: string; emoji: string; isCorrect: boolean; x: number; y: number }

interface TorchTrack {
  getCapabilities?: () => { torch?: boolean } | undefined;
  applyConstraints: (constraints: unknown) => Promise<void>;
  stop: () => void;
}

function Flashlight2D({ content, celebrantName, api }: StagePlayerProps<FlashlightContent>) {
  const objects = useMemo<RoomObject[]>(() => {
    const all = [
      ...content.correct.map((c) => ({ ...c, isCorrect: true })),
      ...content.decoys.map((d) => ({ ...d, isCorrect: false })),
    ];
    // deterministic interleave so the correct objects are not simply first
    const order = [3, 0, 5, 1, 7, 2, 6, 4, 9, 8];
    const arranged = order.filter((i) => i < all.length).map((i) => all[i]);
    all.forEach((o, i) => { if (!arranged.includes(o)) arranged.splice(i, 0, o); });
    return arranged.map((o, i) => ({ ...o, x: POSITIONS[i % POSITIONS.length].x, y: POSITIONS[i % POSITIONS.length].y }));
  }, [content]);

  const roomRef = useRef<HTMLDivElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timersRef = useRef<number[]>([]);
  const finishedRef = useRef(false);

  /* the beam lives in refs + a direct DOM write (no React render per pointer move) */
  const darkRef = useRef<HTMLDivElement | null>(null);
  const beamRef = useRef({ x: 200, y: 100 });
  const glideRef = useRef<{ x: number; y: number } | null>(null);
  const rafRef = useRef(0);
  const [flMsg, setFlMsg] = useState<string | null>(null);
  const [miss, setMiss] = useState(false);
  /** decoys already tried (visibly marked, never charged twice) and objects already charged for a tap in the dark */
  const [tried, setTried] = useState<Set<number>>(new Set());
  const darkChargedRef = useRef<Set<number>>(new Set());
  const [found, setFound] = useState<Set<number>>(new Set());
  const [shakeIdx, setShakeIdx] = useState<number | null>(null);
  const [done, setDone] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [torchBusy, setTorchBusy] = useState(false);
  const [torchMsg, setTorchMsg] = useState<string | null>(null);

  const later = (fn: () => void, ms: number) => { timersRef.current.push(window.setTimeout(fn, ms)); };

  const paint = () => {
    const room = roomRef.current; const dark = darkRef.current;
    if (!room || !dark) return;
    const r = Math.round(room.clientWidth * BEAM_RADIUS_FRAC);
    const { x, y } = beamRef.current;
    dark.style.background = `radial-gradient(circle ${r}px at ${Math.round(x)}px ${Math.round(y)}px, transparent 0px, transparent ${Math.round(r * 0.55)}px, rgba(4,2,1,0.97) ${r}px)`;
  };
  const setBeamNow = (x: number, y: number) => { glideRef.current = null; beamRef.current = { x, y }; paint(); };
  const glideTo = (x: number, y: number) => {
    glideRef.current = { x, y };
    if (rafRef.current) return;
    const step = () => {
      rafRef.current = 0;
      const g = glideRef.current;
      if (!g) return;
      const b = beamRef.current;
      const nx = b.x + (g.x - b.x) * 0.16; const ny = b.y + (g.y - b.y) * 0.16;
      if (Math.hypot(g.x - nx, g.y - ny) < 1.5) { beamRef.current = g; glideRef.current = null; paint(); return; }
      beamRef.current = { x: nx, y: ny }; paint();
      rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
  };

  // beam rests at center-top before the first move
  useEffect(() => {
    const el = roomRef.current;
    if (el) setBeamNow(el.clientWidth / 2, 96);
    const onResize = () => paint();
    window.addEventListener('resize', onResize);
    return () => { window.removeEventListener('resize', onResize); if (rafRef.current) cancelAnimationFrame(rafRef.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stopTorch = () => {
    try { streamRef.current?.getTracks().forEach((t) => t.stop()); } catch { /* ignore */ }
    streamRef.current = null;
    setTorchOn(false);
  };

  // cleanup: timers + torch stream on unmount
  useEffect(() => () => {
    timersRef.current.forEach((t) => window.clearTimeout(t));
    try { streamRef.current?.getTracks().forEach((t) => t.stop()); } catch { /* ignore */ }
    streamRef.current = null;
  }, []);

  const local = (clientX: number, clientY: number) => {
    const el = roomRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    return { x: clientX - rect.left, y: clientY - rect.top };
  };
  /** dragging / hovering: the beam sticks to the finger or mouse */
  const onPointerMove = (e: ReactPointerEvent) => { const p = local(e.clientX, e.clientY); if (p) setBeamNow(p.x, p.y); };
  /** a mouse press happens where the mouse already is; a finger that lands far away does NOT teleport the
      light — it glides over, so tapping blindly around the room cannot "find" anything */
  const onPointerDown = (e: ReactPointerEvent) => {
    const p = local(e.clientX, e.clientY);
    if (!p) return;
    if (e.pointerType === 'mouse' || Math.hypot(p.x - beamRef.current.x, p.y - beamRef.current.y) < 20) setBeamNow(p.x, p.y);
    else glideTo(p.x, p.y);
  };
  const onTouchMove = (e: ReactTouchEvent) => {
    const t = e.touches[0];
    const p = t ? local(t.clientX, t.clientY) : null;
    if (p) setBeamNow(p.x, p.y);
  };
  const flash = (msg: string) => {
    setFlMsg(msg);
    setMiss(true);
    later(() => setMiss(false), 450);
    later(() => setFlMsg((m) => (m === msg ? null : m)), 4000);
  };

  const finishOnce = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    api.finish();
  };

  const onObjectTap = (obj: RoomObject, idx: number) => {
    if (done || found.has(idx) || tried.has(idx)) return;
    const room = roomRef.current;
    if (!room) return;
    const cx = (obj.x / 100) * room.clientWidth; const cy = (obj.y / 100) * room.clientHeight;
    const lit = Math.hypot(cx - beamRef.current.x, cy - beamRef.current.y) <= room.clientWidth * BEAM_RADIUS_FRAC * PICK_FRAC;
    if (!lit) {
      // in the dark: nothing is picked, a small penalty, the light drifts over to where the finger is
      if (!darkChargedRef.current.has(idx)) { darkChargedRef.current.add(idx); api.addPoints(DARK_TAP_PENALTY); }
      api.feedback('bad');
      setShakeIdx(idx);
      later(() => setShakeIdx((s) => (s === idx ? null : s)), 520);
      flash(DARK_MSG);
      return;
    }
    if (obj.isCorrect) {
      api.addPoints(30);
      api.feedback('good');
      const next = new Set(found);
      next.add(idx);
      setFound(next);
      const correctTotal = objects.filter((o) => o.isCorrect).length;
      const foundCorrect = objects.filter((o, i) => o.isCorrect && next.has(i)).length;
      if (foundCorrect >= correctTotal) {
        setDone(true);
        later(finishOnce, 900);
      }
    } else {
      api.addPoints(DECOY_PENALTY);
      setTried((t) => new Set(t).add(idx)); // locked out: no second penalty for the same wrong object
      api.feedback('bad');
      setShakeIdx(idx);
      later(() => setShakeIdx((s) => (s === idx ? null : s)), 520);
      flash(DECOY_MSG);
    }
  };

  const toggleTorch = async () => {
    if (torchOn) { stopTorch(); return; }
    if (torchBusy) return;
    setTorchBusy(true);
    try {
      if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
        setTorchMsg(TORCH_UNSUPPORTED_MSG);
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      const track = stream.getVideoTracks()[0] as unknown as TorchTrack | undefined;
      if (!track) {
        stream.getTracks().forEach((t) => t.stop());
        setTorchMsg(TORCH_UNSUPPORTED_MSG);
        return;
      }
      const caps = typeof track.getCapabilities === 'function' ? track.getCapabilities() : undefined;
      if (!caps || !caps.torch) {
        stream.getTracks().forEach((t) => t.stop());
        setTorchMsg(TORCH_UNSUPPORTED_MSG);
        return;
      }
      await track.applyConstraints({ advanced: [{ torch: true }] });
      streamRef.current = stream;
      setTorchOn(true);
      setTorchMsg(null);
    } catch {
      try { streamRef.current?.getTracks().forEach((t) => t.stop()); } catch { /* ignore */ }
      streamRef.current = null;
      setTorchMsg(TORCH_UNSUPPORTED_MSG);
    } finally {
      setTorchBusy(false);
    }
  };

  const foundObjects = objects.filter((_, i) => found.has(i));
  const correctTotal = objects.filter((o) => o.isCorrect).length;

  return (
    <div className="st">
      <div className="note">{content.instructions}</div>

      <div
        ref={roomRef}
        className={`fl-room${miss ? ' fl-miss' : ''}`}
        onPointerMove={onPointerMove}
        onPointerDown={onPointerDown}
        onTouchMove={onTouchMove}
      >
        <div className="fl-floor" aria-hidden="true" />
        <span className="fl-silhouette" style={{ left: '6%', bottom: '12%', fontSize: 62 }} aria-hidden="true">🛋️</span>
        <span className="fl-silhouette" style={{ right: '5%', bottom: '14%', fontSize: 48 }} aria-hidden="true">🪴</span>
        <span className="fl-silhouette" style={{ left: '44%', top: '52%', fontSize: 40 }} aria-hidden="true">🪑</span>
        <span className="fl-silhouette" style={{ right: '26%', top: '6%', fontSize: 36 }} aria-hidden="true">🖼️</span>

        {objects.map((obj, i) => (
          <button
            type="button"
            key={`${obj.label}-${i}`}
            className={`fl-obj${shakeIdx === i ? ' shake bad-glow' : ''}${tried.has(i) ? ' tried' : ''}`}
            data-tried={tried.has(i) ? 'true' : undefined}
            style={{ left: `${obj.x}%`, top: `${obj.y}%` }}
            aria-label={tried.has(i) ? `${obj.label} (כבר ניסיתם)` : obj.label}
            onClick={() => onObjectTap(obj, i)}
          >
            {obj.emoji}
          </button>
        ))}

        <div ref={darkRef} className="fl-dark" aria-hidden="true" />

        {objects.map((obj, i) => (found.has(i) ? (
          <div key={`found-${obj.label}-${i}`} className="fl-found pop-in" style={{ left: `${obj.x}%`, top: `${obj.y}%` }} aria-hidden="true">
            {obj.emoji}
            <span className="fl-found-check"><Icon name="check" size={15} /></span>
          </div>
        ) : null))}
      </div>

      <div className={`fl-msg-live${flMsg ? ' on' : ''}`} role="status" data-testid="fl-feedback">{flMsg ?? ''}</div>
      {done ? (
        <div className="st-win fl-success pop-in"><Icon name="check" /><h3>מצאתם את כל החפצים של {celebrantName}!</h3></div>
      ) : flMsg ? null : <p className="muted fl-tip">גררו כדי להאיר. אפשר להקיש על חפץ רק כשהוא מואר.</p>}

      <div className="fl-foot">
        <div className="fl-basket">
          <span>בסל: {foundObjects.length} מתוך {correctTotal}</span>
          {foundObjects.map((o) => (
            <span key={o.label} className="chip pop-in">{o.emoji} {o.label}</span>
          ))}
        </div>
        <button type="button" className="btn btn-ghost" aria-pressed={torchOn} disabled={torchBusy} onClick={() => { void toggleTorch(); }}>
          <Icon name="torch" size={20} /> {torchOn ? 'כיבוי הפנס' : 'פנס אמיתי'}
        </button>
      </div>
      {torchMsg ? <Msg kind="info">{torchMsg}</Msg> : null}
    </div>
  );
}

export function Player(props: StagePlayerProps<FlashlightContent>) {
  if (isWebGLAvailable()) {
    return (
      <Suspense fallback={<div className="panel pop-in" style={{ textAlign: 'center', fontWeight: 700 }}>טוען את החדר התלת־ממדי…</div>}>
        <LazyFlashlightRoom3D {...props} />
      </Suspense>
    );
  }
  return <Flashlight2D {...props} />;
}

export function Editor({ content, onChange }: StageEditorProps<FlashlightContent>) {
  return (
    <div>
      <PairsListField label="2 החפצים הנכונים" values={content.correct} onChange={(v) => onChange({ ...content, correct: v })} />
      <PairsListField label="חפצים מסיחים" values={content.decoys} onChange={(v) => onChange({ ...content, decoys: v })} />
    </div>
  );
}
