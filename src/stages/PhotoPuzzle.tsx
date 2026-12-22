import { useEffect, useRef, useState } from 'react';
import type { StagePlayerProps, StageEditorProps, PhotoPuzzleContent } from '../types';
import { TextField } from '../components/ui';
import { compressImageFile, compressImageSource, needsCompression } from '../lib/image';
import { Icon } from '../ui/icons';
import { Msg } from './Msg';
import './stages.css';
import './photo-puzzle.css';

/* ---------- color helpers ---------- */
function hexToRgb(hex: string): { r: number; g: number; b: number } {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h || '000000', 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}
function rgbToHex(r: number, g: number, b: number): string {
  const p = (v: number) => Math.round(v).toString(16).padStart(2, '0');
  return `#${p(r)}${p(g)}${p(b)}`;
}
function rgbToHsv(r: number, g: number, b: number): { h: number; s: number; v: number } {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn), d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60; if (h < 0) h += 360;
  }
  return { h, s: max === 0 ? 0 : d / max, v: max };
}
function hueName(h: number): string {
  if (h < 15 || h >= 345) return 'אדום';
  if (h < 42) return 'כתום';
  if (h < 70) return 'צהוב';
  if (h < 160) return 'ירוק';
  if (h < 200) return 'תכלת';
  if (h < 260) return 'כחול';
  if (h < 320) return 'סגול';
  return 'ורוד';
}
function hueDist(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

interface Sampled { hue: number; hex: string; r: number; g: number; b: number; sat: number }

function analyzeImage(img: HTMLImageElement, targetHex: string): { ok: boolean; sampled: Sampled } {
  const size = 48;
  const canvas = document.createElement('canvas');
  canvas.width = size; canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no ctx');
  ctx.drawImage(img, 0, 0, size, size);
  const data = ctx.getImageData(0, 0, size, size).data;
  let sinSum = 0, cosSum = 0, count = 0, rSum = 0, gSum = 0, bSum = 0;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const { h, s, v } = rgbToHsv(r, g, b);
    if (s > 0.25 && v >= 0.15 && v <= 0.95) {
      const rad = (h * Math.PI) / 180;
      sinSum += Math.sin(rad); cosSum += Math.cos(rad);
      rSum += r; gSum += g; bSum += b; count++;
    }
  }
  let sampled: Sampled;
  if (count >= 8) {
    let hue = (Math.atan2(sinSum, cosSum) * 180) / Math.PI;
    if (hue < 0) hue += 360;
    const ar = rSum / count, ag = gSum / count, ab = bSum / count;
    sampled = { hue, hex: rgbToHex(ar, ag, ab), r: ar, g: ag, b: ab, sat: rgbToHsv(ar, ag, ab).s };
  } else {
    // fallback: overall average
    let n = 0, ar = 0, ag = 0, ab = 0;
    for (let i = 0; i < data.length; i += 4) { ar += data[i]; ag += data[i + 1]; ab += data[i + 2]; n++; }
    ar /= n; ag /= n; ab /= n;
    const hsv = rgbToHsv(ar, ag, ab);
    sampled = { hue: hsv.h, hex: rgbToHex(ar, ag, ab), r: ar, g: ag, b: ab, sat: hsv.s };
  }
  const t = hexToRgb(targetHex);
  const tHsv = rgbToHsv(t.r, t.g, t.b);
  let ok: boolean;
  if (tHsv.s < 0.18) {
    const dist = Math.sqrt((sampled.r - t.r) ** 2 + (sampled.g - t.g) ** 2 + (sampled.b - t.b) ** 2);
    ok = dist < 60;
  } else {
    ok = hueDist(sampled.hue, tHsv.h) <= 28;
  }
  return { ok, sampled };
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('load failed'));
    img.src = src;
  });
}

function shuffledPerm(): number[] {
  const base = [0, 1, 2, 3, 4, 5, 6, 7, 8];
  for (let attempt = 0; attempt < 60; attempt++) {
    const arr = [...base];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    const misplaced = arr.filter((v, i) => v !== i).length;
    if (misplaced >= 6) return arr;
  }
  return [1, 2, 0, 4, 5, 3, 7, 8, 6];
}

/* ---------- Player ---------- */
type ColorPhase = 'idle' | 'cam' | 'checking' | 'miss' | 'error';

export function Player({ content, api }: StagePlayerProps<PhotoPuzzleContent>) {
  const [step, setStep] = useState<'color' | 'puzzle'>('color');
  const [phase, setPhase] = useState<ColorPhase>('idle');
  const [feedbackMsg, setFeedbackMsg] = useState('');
  const [sampledHex, setSampledHex] = useState<string | null>(null);

  const [perm, setPerm] = useState<number[]>(() => shuffledPerm());
  const [selected, setSelected] = useState<number | null>(null);
  const [moves, setMoves] = useState(0);
  const [showOriginal, setShowOriginal] = useState(false);
  /** press and hold = peek until release; a short tap = keep it open until the next tap */
  const peekRef = useRef<{ was: boolean; at: number } | null>(null);
  const [solvedPuzzle, setSolvedPuzzle] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const finishedRef = useRef(false);
  const timersRef = useRef<number[]>([]);

  const stopStream = () => {
    if (streamRef.current) { streamRef.current.getTracks().forEach((t) => t.stop()); streamRef.current = null; }
  };
  useEffect(() => {
    const timers = timersRef.current;
    aliveRef.current = true;
    return () => { aliveRef.current = false; stopStream(); timers.forEach((t) => window.clearTimeout(t)); };
  }, []);
  const later = (fn: () => void, ms: number) => { const id = window.setTimeout(fn, ms); timersRef.current.push(id); };

  const goPuzzle = () => { stopStream(); setStep('puzzle'); };

  const rewardedRef = useRef(false);
  const handleSample = async (src: string) => {
    if (rewardedRef.current) return; // the colour mission pays once
    setPhase('checking');
    try {
      const img = await loadImage(src);
      const { ok, sampled } = analyzeImage(img, content.targetColor);
      setSampledHex(sampled.hex);
      if (rewardedRef.current) return;
      if (ok) {
        rewardedRef.current = true;
        api.addPoints(40);
        api.feedback('good');
        setFeedbackMsg('צבע נכון! פותחים את הפאזל…');
        setPhase('idle');
        later(goPuzzle, 800);
      } else {
        setPhase('miss');
        setFeedbackMsg(`הצבע שצילמתם קרוב ל־${hueName(sampled.hue)}, חפשו ${content.targetColorName}. התקרבו כך שהצבע ימלא את כל התמונה. אין קנס, אפשר לנסות שוב.`);
      }
    } catch {
      setPhase('error');
      setFeedbackMsg('לא הצלחנו לקרוא את התמונה — נסו שוב או דלגו לפאזל.');
    }
  };

  const aliveRef = useRef(true);

  const openCamera = async () => {
    setFeedbackMsg('');
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('unavailable');
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      if (!aliveRef.current) { stream.getTracks().forEach((t) => t.stop()); return; } // the player left while the permission dialog was open
      streamRef.current = stream;
      setPhase('cam');
      requestAnimationFrame(() => {
        if (videoRef.current) { videoRef.current.srcObject = stream; void videoRef.current.play().catch(() => undefined); }
      });
    } catch {
      setPhase('error');
      setFeedbackMsg('המצלמה לא זמינה כרגע — אפשר להעלות תמונה מהגלריה או לדלג לפאזל.');
    }
  };

  useEffect(() => {
    if (phase === 'cam' && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      void videoRef.current.play().catch(() => undefined);
    }
  }, [phase]);

  const capture = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth; canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    stopStream();
    void handleSample(dataUrl);
  };

  const onFile = (file: File | null) => {
    if (!file || phase === 'checking') return;
    const reader = new FileReader();
    reader.onload = () => { if (typeof reader.result === 'string') void handleSample(reader.result); };
    reader.readAsDataURL(file);
  };

  // The live getUserMedia hunt is an enhancement for secure contexts only.
  // The reliable contract everywhere (incl. file://): the camera button is a
  // file input with capture="environment" (opens the device camera app), and
  // the gallery input has NO capture attribute (opens the gallery).
  const liveCamAvailable = typeof window !== 'undefined'
    && window.isSecureContext
    && typeof navigator !== 'undefined'
    && !!navigator.mediaDevices?.getUserMedia;

  const tapTile = (pos: number) => {
    if (solvedPuzzle) return;
    if (selected === null) { setSelected(pos); return; }
    if (selected === pos) { setSelected(null); return; }
    const next = [...perm];
    [next[selected], next[pos]] = [next[pos], next[selected]];
    setPerm(next);
    setSelected(null);
    setMoves((m) => m + 1);
    if (next.every((v, i) => v === i)) {
      setSolvedPuzzle(true);
      api.feedback('good');
      later(() => { if (!finishedRef.current) { finishedRef.current = true; api.finish(); } }, 1000);
    }
  };

  const inPlace = perm.filter((v, i) => v === i).length;

  return (
    <div className="st photo-wrap">
      <div className="note">{content.instructions}</div>

      {step === 'color' && (
        <>
          <div className="panel photo-task">
            <div className="photo-swatch-big" style={{ background: content.targetColor }} aria-hidden="true" />
            <div>
              <h3>משימת צבע</h3>
              <p>מצאו סביבכם משהו בצבע <b>{content.targetColorName}</b> וצלמו אותו. כך נפתח הפאזל.</p>
            </div>
          </div>

          {feedbackMsg && (
            <Msg kind={phase === 'miss' || phase === 'error' ? 'bad' : 'good'}>
              {feedbackMsg}
              {phase === 'miss' && sampledHex && (
                <span className="photo-swatch-row">
                  <span><i className="photo-swatch" style={{ background: sampledHex }} /> צילמתם</span>
                  <span><i className="photo-swatch" style={{ background: content.targetColor }} /> מחפשים</span>
                </span>
              )}
            </Msg>
          )}

          {phase === 'cam' ? (
            <div className="photo-actions pop-in">
              <video ref={videoRef} className="photo-cam-video" autoPlay playsInline muted />
              <button type="button" className="btn btn-coral btn-big" onClick={capture}><Icon name="camera" /> צילום</button>
              <button type="button" className="btn btn-ghost" onClick={() => { stopStream(); setPhase('idle'); }}>ביטול</button>
            </div>
          ) : (
            <div className="photo-actions">
              <label className="btn btn-coral btn-big" style={phase === 'checking' ? { cursor: 'wait', opacity: 0.7 } : undefined} data-testid="photo-camera-btn">
                <Icon name="camera" /> {phase === 'checking' ? 'בודקים את הצבע…' : 'צילום במצלמה'}
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  data-testid="photo-camera-input"
                  className="photo-file-input"
                  onChange={(e) => { onFile(e.target.files?.[0] ?? null); e.target.value = ''; }}
                />
              </label>
              <label className="btn btn-teal" data-testid="photo-gallery-btn">
                תמונה מהגלריה
                <input
                  type="file"
                  accept="image/*"
                  data-testid="photo-gallery-input"
                  className="photo-file-input"
                  onChange={(e) => { onFile(e.target.files?.[0] ?? null); e.target.value = ''; }}
                />
              </label>
              {liveCamAvailable && (
                <button type="button" className="btn btn-ghost" onClick={() => { void openCamera(); }} disabled={phase === 'checking'}>צילום חי מתוך המשחק</button>
              )}
              <button type="button" className="photo-skip" onClick={goPuzzle}>לדלג על הצילום, ישר לפאזל</button>
            </div>
          )}
        </>
      )}

      {step === 'puzzle' && !solvedPuzzle && (
        <>
          <div className="st-bar">
            <span>במקום <b>{inPlace}</b> מתוך 9</span>
            <span>מהלכים <b>{moves}</b></span>
            <button
              type="button"
              className="btn btn-ghost photo-peek"
              aria-pressed={showOriginal}
              onPointerDown={() => { peekRef.current = { was: showOriginal, at: Date.now() }; setShowOriginal(true); }}
              onPointerLeave={() => { if (peekRef.current) { peekRef.current = null; setShowOriginal(false); } }}
              onClick={() => { const k = peekRef.current; peekRef.current = null; setShowOriginal(k ? !k.was && Date.now() - k.at < 350 : (v) => !v); }}
            ><Icon name="eye" size={19} /> {showOriginal ? 'סגירה' : 'הצג מקור'}</button>
          </div>
          <div className="photo-board">
            <div className="photo-grid" role="group" aria-label="פאזל תמונה">
              {perm.map((tileIdx, pos) => (
                <button
                  key={pos}
                  type="button"
                  aria-label={`חתיכה ${pos + 1}`}
                  aria-pressed={selected === pos}
                  className={`photo-tile ${selected === pos ? 'is-selected' : ''} ${tileIdx === pos ? 'is-correct-pos' : ''}`}
                  style={{
                    backgroundImage: `url("${content.imageUrl}")`,
                    backgroundSize: '300% 300%',
                    backgroundPosition: `${(tileIdx % 3) * 50}% ${Math.floor(tileIdx / 3) * 50}%`,
                  }}
                  onClick={() => tapTile(pos)}
                />
              ))}
            </div>
            {showOriginal && <img className="photo-original photo-over" src={content.imageUrl} alt={content.caption} />}
          </div>
          <p className="muted photo-tip" role="status">
            {selected === null ? 'הקישו על שתי חתיכות כדי להחליף ביניהן. חתיכה במקום מקבלת מסגרת ירוקה.' : 'ועכשיו החתיכה השנייה.'}
          </p>
        </>
      )}

      {solvedPuzzle && (
        <div className="st-win photo-win pop-in">
          <img className="photo-original" src={content.imageUrl} alt={content.caption} />
          <h3>הפאזל הושלם ב־{moves} מהלכים!</h3>
          <p>{content.caption}</p>
        </div>
      )}
    </div>
  );
}

export function Editor({ content, onChange }: StageEditorProps<PhotoPuzzleContent>) {
  const [status, setStatus] = useState<{ kind: 'ok' | 'err' | 'busy'; text: string } | null>(null);
  // v9: every upload is resized to <= 600x450 and compressed (WebP q0.75, < 30 KB)
  // BEFORE it reaches state / localStorage / the share link.
  const onUpload = (file: File | null) => {
    if (!file) return;
    setStatus({ kind: 'busy', text: 'מקטין ודוחס את התמונה…' });
    compressImageFile(file)
      .then((r) => {
        onChange({ ...content, imageUrl: r.dataUrl });
        setStatus({ kind: 'ok', text: `התמונה הוקטנה ל־${r.width}×${r.height} · ${Math.max(1, Math.round(r.bytes / 1024))}KB — מתאימה לשיתוף בקישור ✓` });
      })
      .catch((err: unknown) => {
        console.warn('[EscapeMe] image upload failed', err);
        setStatus({ kind: 'err', text: 'לא הצלחנו לקרוא את התמונה. נסו קובץ אחר (JPG / PNG / WebP).' });
      });
  };
  const heavy = needsCompression(content.imageUrl);

  return (
    <div>
      <TextField label="קישור לתמונה" value={content.imageUrl} onChange={(v) => onChange({ ...content, imageUrl: v })} />
      <div className="field">
        <label>העלאת תמונה מהמכשיר (תוקטן ותידחס אוטומטית ל־600×450)</label>
        <label className="btn btn-teal" style={{ alignSelf: 'flex-start' }}>
          בחרו תמונה להעלאה
          <input type="file" accept="image/*" data-testid="photo-upload-input" style={{ display: 'none' }} onChange={(e) => { onUpload(e.target.files?.[0] ?? null); e.target.value = ''; }} />
        </label>
        {status ? <p className="muted" data-testid="photo-upload-status" role="status" style={{ fontWeight: 700, color: status.kind === 'err' ? 'var(--coral-dark)' : undefined }}>{status.text}</p> : null}
        {heavy ? (
          <p className="muted" style={{ fontWeight: 700, color: 'var(--coral-dark)' }}>
            התמונה השמורה כבדה מדי לקישור שיתוף.{' '}
            <button type="button" className="btn btn-ghost" style={{ fontSize: 15 }} onClick={() => {
              setStatus({ kind: 'busy', text: 'דוחס…' });
              compressImageSource(content.imageUrl).then((r) => { onChange({ ...content, imageUrl: r.dataUrl }); setStatus({ kind: 'ok', text: `נדחסה ל־${Math.max(1, Math.round(r.bytes / 1024))}KB ✓` }); })
                .catch(() => setStatus({ kind: 'err', text: 'הדחיסה נכשלה — העלו את התמונה מחדש.' }));
            }}>דחיסה עכשיו</button>
          </p>
        ) : null}
        {content.imageUrl ? <img src={content.imageUrl} alt="תצוגה מקדימה" style={{ width: '100%', borderRadius: 12, marginTop: 8, boxShadow: '0 6px 14px rgba(0,0,0,.2)' }} /> : null}
      </div>
      <TextField label="כיתוב לתמונה" value={content.caption} onChange={(v) => onChange({ ...content, caption: v })} />
      <div className="field">
        <label>צבע למשימת הצילום</label>
        <input type="color" aria-label="צבע למשימת הצילום" className="photo-color-input" value={content.targetColor} onChange={(e) => onChange({ ...content, targetColor: e.target.value })} />
      </div>
      <TextField label="שם הצבע (למשל: כתום, אדום־כתום, טורקיז)" value={content.targetColorName} onChange={(v) => onChange({ ...content, targetColorName: v })} />
    </div>
  );
}
