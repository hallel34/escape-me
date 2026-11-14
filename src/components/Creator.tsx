import { useEffect, useId, useRef, useState } from 'react';
import type { GameConfig, InRoomPuzzle, RoomId, StageContent, StagePlacement, StageType, WorldConfig, WorldPickup } from '../types';
import { STAGE_ORDER_ALL } from '../types';
import { DEMO_CONFIG } from '../demo';
import {
  CODE_MAX, CODE_MIN, SAVE_ERROR_TEXT, SHARE_LINK_SAFE_LENGTH, defaultWorld, encodeConfig, exportJSON,
  firstFreeHotspot, hasRecording, normalizeConfig, parseImportedDetailed, sanitizeInRoom, saveDraft, spotKey, spotUses, stripHeavy,
} from '../store';
import { NAME_VAR, checkReadiness, deepFill } from '../validation';
import type { Issue } from '../validation';
import InRoomPuzzleView from './InRoomPuzzle';
import { hotspotDef, roomLabel } from '../world/catalog';
import { compressImageSource, needsCompression } from '../lib/image';
import { STAGE_META } from '../stages/registry';
import { Clapper, StringListField, TextAreaField, TextField } from './ui';
import { ROOMS } from '../world/catalog';
import { feedbackBuzz } from '../lib/device';
import '../world/world-ui.css';

const STEPS = ['פרטים', 'בחירת שלבים', 'מיקום בבית', 'תוכן', 'סיום ושיתוף'];

function SelectField({ label, value, options, onChange, testId }: { label: string; value: string; options: { value: string; label: string; disabled?: boolean }[]; onChange: (v: string) => void; testId?: string }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} className="world-select" data-testid={testId} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => (<option key={o.value} value={o.value} disabled={o.disabled}>{o.label}</option>))}
      </select>
    </div>
  );
}

function clone<T>(v: T): T { return JSON.parse(JSON.stringify(v)) as T; }

export default function Creator({ initial, initialStep = 0, onSave, onPlay, onBack }: { initial: GameConfig; initialStep?: number; onSave: (c: GameConfig) => void; onPlay: (c: GameConfig) => void; onBack: () => void }) {
  const [draft, setDraft] = useState<GameConfig>(() => {
    const c = clone(initial);
    if (!c.world) c.world = defaultWorld(c.celebrantName, c.stageOrder);
    return c;
  });
  const [step, setStepRaw] = useState(initialStep);
  /** one puzzle open at a time (accordion) instead of every field of every stage on one page */
  const [openStage, setOpenStage] = useState<StageType | null>(null);
  const [importIssues, setImportIssues] = useState<Issue[] | null>(null);
  const titleRef = useRef<HTMLDivElement | null>(null);
  const setStep = (n: number) => {
    setStepRaw(n);
    // land at the top of the new screen with focus on its title (keyboard / screen-reader order)
    window.requestAnimationFrame(() => { window.scrollTo({ top: 0 }); titleRef.current?.focus(); });
  };
  const [savedAt, setSavedAt] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [preview, setPreview] = useState<StageType | null>(null);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const firstRender = useRef(true);

  const showToast = (msg: string) => { setToast(msg); window.setTimeout(() => setToast(null), 2600); };

  // AUTO-SAVE: debounce 600ms on any draft change
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    // The DRAFT is saved in whatever state it is (4 stages, no name…) together with the wizard step (QA-01).
    const id = window.setTimeout(() => {
      const r = saveDraft(draft, step);
      setSavedAt(r.ok); // "נשמר" only after the write succeeded
      setStorageError(r.ok ? null : SAVE_ERROR_TEXT[r.reason]);
    }, 600);
    return () => window.clearTimeout(id);
  }, [draft, step]);

  const selected = draft.stageOrder;
  const canProceedStages = selected.length === 5;

  const toggleStage = (t: StageType) => {
    setSavedAt(false);
    if (selected.includes(t)) setDraft({ ...draft, stageOrder: selected.filter((s) => s !== t) });
    else if (selected.length < 5) {
      // a newly chosen stage gets a real, FREE spot right away (never an implicit / colliding default)
      const w = draft.world as WorldConfig;
      const taken = new Set(spotUses(w, selected).map((u) => u.key));
      const cur = w.placements[t];
      const spot = cur && !taken.has(spotKey(cur.room, cur.hotspot)) ? cur : { ...(cur ?? { mode: 'overlay' as const }), ...(firstFreeHotspot('living', taken) ?? { room: 'living' as RoomId, hotspot: 'sofa' }) };
      setDraft({ ...draft, stageOrder: [...selected, t], world: { ...w, placements: { ...w.placements, [t]: spot } } });
    }
  };

  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir; if (j < 0 || j >= selected.length) return;
    const next = [...selected]; const tmp = next[i]; next[i] = next[j]; next[j] = tmp;
    setDraft({ ...draft, stageOrder: next });
  };

  const patchContent = (t: StageType, nextContent: StageContent) => {
    setDraft({ ...draft, contents: { ...draft.contents, [t]: nextContent } });
  };

  const world = draft.world as WorldConfig;
  const patchWorld = (next: Partial<WorldConfig>) => setDraft({ ...draft, world: { ...world, ...next } });
  const placementOf = (t: StageType): StagePlacement =>
    world.placements[t] ?? { room: 'living', hotspot: 'sofa', mode: 'overlay' };
  /* ---- hotspot occupancy: one (room, object) holds one stage / hidden item / final target ---- */
  const uses = spotUses(world, selected);
  const takenExcept = (kind: 'stage' | 'pickup' | 'final', id: string): Set<string> =>
    new Set(uses.filter((u) => !(u.kind === kind && u.id === id)).map((u) => u.key));
  const ownerOf = (room: RoomId, hotspot: string, kind: 'stage' | 'pickup' | 'final', id: string): string | null =>
    uses.find((u) => u.key === spotKey(room, hotspot) && !(u.kind === kind && u.id === id))?.owner ?? null;
  const readiness = checkReadiness(draft);
  const blocked = readiness.errors.length > 0;
  const nameError = draft.celebrantName.trim() === '' ? 'צריך לכתוב שם כדי לשחק או לשתף (הטיוטה נשמרת גם בלי שם).' : null;
  const jumpTo = (is: Issue) => { if (is.stage) setOpenStage(is.stage); setStep(is.step); };
  const readinessBox = (title: string) => (
    <div className="readiness" data-testid="readiness">
      {blocked ? (
        <div className="problem-box" role="alert" data-testid="config-problems">
          <strong>{title}</strong>
          <ul>{readiness.errors.map((is) => (
            <li key={is.path + is.message}>{is.message}{is.step !== step || is.stage ? <button type="button" className="link-btn" onClick={() => jumpTo(is)}>לתיקון ←</button> : null}</li>
          ))}</ul>
        </div>
      ) : (
        <div className="ok-box" role="status" data-testid="ready-ok">✅ המשחק פתיר ומוכן: 5 שלבים שונים, כל חפץ פנוי, ויש דרך לפתוח את היעד הסופי.</div>
      )}
      {readiness.warnings.length > 0 ? (
        <div className="warn-box" data-testid="config-warnings">
          <strong>פתיר — אבל עוד לא אישי:</strong>
          <ul>{readiness.warnings.map((is) => (
            <li key={is.path}>{is.message}<button type="button" className="link-btn" onClick={() => jumpTo(is)}>לעריכה ←</button></li>
          ))}</ul>
        </div>
      ) : null}
    </div>
  );
  const patchPlacement = (t: StageType, next: Partial<StagePlacement>) => {
    const cur = placementOf(t);
    const merged = { ...cur, ...next };
    if (next.room && next.room !== cur.room) {
      // first FREE object in the new room (v8 always jumped to object #0 and could land on another stage)
      const free = firstFreeHotspot(next.room, takenExcept('stage', t));
      merged.hotspot = free && free.room === next.room ? free.hotspot : (ROOMS.find((r) => r.id === next.room)?.hotspots[0]?.id ?? merged.hotspot);
    }
    patchWorld({ placements: { ...world.placements, [t]: merged } });
  };
  const patchInRoom = (t: StageType, next: Partial<InRoomPuzzle>) => {
    const cur = placementOf(t);
    const base: InRoomPuzzle = cur.inRoom ?? { kind: 'riddle', prompt: '', options: ['', '', '', ''], correctIndex: 0, successText: '' };
    patchPlacement(t, { inRoom: { ...base, ...next } });
  };
  const itemOptions = [{ value: '', label: '— ללא פריט —' }, ...Object.entries(world.items).map(([id, it]) => ({ value: id, label: `${it.emoji} ${it.label}` }))];
  const roomOptions = ROOMS.map((r) => ({ value: r.id, label: `${r.emoji} ${r.label}` }));
  /** Objects of a room; the ones already used by something else are marked and cannot be picked. */
  const hotspotOptions = (room: RoomId, kind: 'stage' | 'pickup' | 'final', id: string, current: string) =>
    (ROOMS.find((r) => r.id === room)?.hotspots ?? []).map((h) => {
      const owner = ownerOf(room, h.id, kind, id);
      return { value: h.id, label: owner ? `🚫 ${h.label} — תפוס (${owner})` : `${h.emoji} ${h.label}`, disabled: !!owner && h.id !== current };
    });
  const spotWarning = (room: RoomId, hotspot: string, kind: 'stage' | 'pickup' | 'final', id: string) => {
    const owner = ownerOf(room, hotspot, kind, id);
    return owner ? <p className="spot-conflict" role="alert">⚠️ החפץ הזה כבר תפוס על ידי {owner} — בחרו חפץ אחר.</p> : null;
  };
  /** Chips showing every object of the room: free / taken / mine. */
  const spotChips = (room: RoomId, kind: 'stage' | 'pickup' | 'final', id: string, current: string) => (
    <div className="spot-chips" aria-label="חפצים בחדר">
      {(ROOMS.find((r) => r.id === room)?.hotspots ?? []).map((h) => {
        const owner = ownerOf(room, h.id, kind, id);
        const cls = h.id === current ? (owner ? 'clash' : 'mine') : owner ? 'taken' : 'free';
        return <span key={h.id} className={`spot-chip ${cls}`} title={owner ?? 'פנוי'}>{h.emoji} {h.label}{owner ? ` · ${owner}` : ''}</span>;
      })}
    </div>
  );

  /** The game exactly as a player will load it (sanitised); null + toast when something must be fixed first. */
  const ready = (): GameConfig | null => {
    if (blocked) { showToast('יש לתקן את הבעיות המסומנות לפני שמירה / שיתוף'); return null; }
    const c = normalizeConfig(draft);
    if (!c) showToast('המשחק לא תקין — בדקו את השלבים');
    return c;
  };

  const copyLink = async () => {
    const base = ready();
    if (!base) return;
    setBusy(true);
    const notes: string[] = [];
    try {
      // an embedded photo that is still heavy (old save / imported JSON) is compressed before it goes into the link
      const photo = base.contents['photo-puzzle'] as { imageUrl: string };
      if (needsCompression(photo.imageUrl)) {
        try {
          const r = await compressImageSource(photo.imageUrl);
          photo.imageUrl = r.dataUrl;
          setDraft({ ...draft, contents: { ...draft.contents, 'photo-puzzle': { ...draft.contents['photo-puzzle'], imageUrl: r.dataUrl } as StageContent } });
        } catch (err) { console.warn('[EscapeMe] could not compress the photo for sharing', err); }
      }
      if (hasRecording(base)) notes.push('🎙️ ההקלטה הקולית לא עוברת בקישור — היא נשמרת רק במכשיר הזה ובקובץ JSON. מי שיפתח את הקישור ישמע הקראה אוטומטית של הטקסט. כדי להעביר גם את ההקלטה, שלחו את קובץ ה־JSON ("ייצוא JSON").');
      const link = `${window.location.origin}${window.location.pathname}#g=${encodeConfig(stripHeavy(base))}`;
      if (link.length > SHARE_LINK_SAFE_LENGTH) {
        notes.push(`⚠️ הקישור ארוך מאוד (${Math.round(link.length / 1000)} אלף תווים) ועלול להיחתך בוואטסאפ. הקטינו או הסירו את התמונה, או שלחו קובץ JSON במקום.`);
      }
      setShareNote(notes.length ? notes.join('\n') : null);
      try {
        await navigator.clipboard.writeText(link);
        setCopied(true); showToast('הקישור הועתק! 🔗'); window.setTimeout(() => setCopied(false), 2000);
      } catch (err) {
        console.warn('[EscapeMe] clipboard unavailable — showing the link instead', err);
        window.prompt('העתיקו את הקישור לשיתוף:', link);
      }
    } finally { setBusy(false); }
  };

  const downloadJSON = () => {
    if (!ready()) return;
    const blob = new Blob([exportJSON(draft)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = 'escapeme-game.json'; a.click();
    URL.revokeObjectURL(url);
  };

  const applyImport = (text: string) => {
    // Invalid input never replaces the current draft: it is refused with the exact reasons (QA-03).
    const r = parseImportedDetailed(text);
    if (r.ok) { setDraft(r.config); setImportText(''); setImportIssues(null); showToast('המשחק יובא בהצלחה ✓'); }
    else { setImportIssues(r.issues); showToast('הייבוא נדחה — הטיוטה שלכם לא השתנתה'); }
  };

  return (
    <div className="screen-enter" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <Clapper />
      <div className="stepper">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong style={{ fontSize: 19 }} ref={titleRef} tabIndex={-1} data-testid="creator-title">🎬 במאי · {STEPS[step]}</strong>
          <span className="autosave-status">{savedAt ? 'נשמר אוטומטית ✓' : ''}</span>
        </div>
        <div style={{ height: 8 }} />
        <div className="stepper-steps">
          {STEPS.map((s, i) => (
            <div key={s} className={`stepper-step${i === step ? ' active' : ''}${i < step ? ' done' : ''}`}>{i + 1} · {s}</div>
          ))}
        </div>
        <div className="stepper-bar"><div className="stepper-fill" style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} /></div>
      </div>

      {storageError ? (
        <div className="app-banner app-banner-error" role="alert" data-testid="storage-error">
          <span>💾 {storageError}</span>
          <button type="button" className="btn btn-green" onClick={downloadJSON}>⬇ ייצוא JSON עכשיו</button>
        </div>
      ) : null}
      {step === 2 && blocked ? readinessBox('צריך לתקן לפני שאפשר לשחק:') : null}

      {step === 0 && (
        <div className="card">
          <h2 className="section-title">1 · פרטים</h2>
          <TextField label="שם כלת בת המצווה" value={draft.celebrantName} onChange={(v) => setDraft({ ...draft, celebrantName: v })} placeholder="למשל: ערבה" error={nameError} testId="name-input" />
          <label className="toggle-row">
            <span>הצגת התשובה הנכונה בסוף כל שלב</span>
            <span className="switch"><input type="checkbox" checked={draft.showAnswers} onChange={(e) => setDraft({ ...draft, showAnswers: e.target.checked })} /><span /></span>
          </label>
          <div className="quick-path">
            <strong>⚡ מסלול מהיר</strong>
            <p style={{ margin: '4px 0 8px' }}>כתבו שם — והתבנית המוכנה (5 חידות, מיקומים, תיק ויעד סופי) כבר פתירה. אחר כך אפשר לחזור ולהחליף פרטים אישיים, חידה אחת בכל פעם.</p>
            <button type="button" className="btn btn-coral" data-testid="quick-path" disabled={!!nameError} onClick={() => setStep(4)}>⚡ דלגו ישר לסיום ולמשחק</button>
          </div>
        </div>
      )}

      {step === 1 && (
        <>
          <div className="card">
            <h2 className="section-title">2 · בחירת שלבים</h2>
            <p style={{ fontWeight: 700 }}>נבחרו {selected.length} מתוך 5{canProceedStages ? ' · כל השלבים הנבחרים עם תוכן מוכן ✓' : ''}</p>
            <p className="muted">לחיצה מוסיפה שלב (לפי סדר הלחיצה), לחיצה על שלב נבחר מסירה אותו.</p>
            <div style={{ height: 8 }} />
            <div className="stage-picker-grid">
              {STAGE_ORDER_ALL.map((t) => {
                const m = STAGE_META[t]; const idx = selected.indexOf(t); const isSel = idx >= 0;
                const blocked = !isSel && selected.length >= 5;
                return (
                  <button type="button" key={t} className={`gallery-card${isSel ? ' selected' : ''}`} style={blocked ? { opacity: .45 } : undefined} onClick={() => toggleStage(t)}>
                    <div className={`gallery-art art-${t}`}><span className="gallery-art-letter">{m.title.charAt(0)}</span></div>
                    <div className="gallery-body">
                      <div className="stage-picker-title">{m.title}</div>
                      <div className="stage-picker-tagline">{m.tagline}</div>
                    </div>
                    {isSel ? <span className="stage-picker-badge">{idx + 1}</span> : null}
                  </button>
                );
              })}
            </div>
          </div>
          {selected.length > 0 && (
            <div className="card">
              <h3 className="section-title">סדר השלבים במשחק</h3>
              <div className="selected-list">
                {selected.map((t, i) => (
                  <div className="selected-row" key={t}>
                    <span className="chip chip-teal">{i + 1}</span><span>{STAGE_META[t].emoji}</span>
                    <span style={{ flex: 1 }}>{STAGE_META[t].title}</span>
                    <button type="button" className="icon-btn" aria-label="למעלה" onClick={() => move(i, -1)}>↑</button>
                    <button type="button" className="icon-btn" aria-label="למטה" onClick={() => move(i, 1)}>↓</button>
                    <button type="button" className="icon-btn" aria-label="הסרה" onClick={() => toggleStage(t)}>✕</button>
                  </div>
                ))}
              </div>
              {!canProceedStages ? <p className="muted">יש לבחור בדיוק 5 שלבים כדי להמשיך (נבחרו {selected.length}).</p> : null}
            </div>
          )}
        </>
      )}

      {step === 2 && (
        <>
          <div className="card">
            <h2 className="section-title">3 · הבית והמטרה 🏠</h2>
            <TextAreaField label="🎯 מטרת המשחק (מה השחקנים צריכים להשיג?)" value={world.goal} onChange={(v) => patchWorld({ goal: v })} placeholder="למשל: המתנה נעולה בכספת — מצאו את המפתח ואת הקוד!" />
            <p className="muted">השחקנים מסתובבים בבית תלת־ממדי. כל שלב יושב על חפץ בחדר — בחרו איפה, ואיך פותרים אותו: מיני־משחק שנפתח מהחפץ, או חידה שפותרים בתוך החדר עצמו.</p>
          </div>

          <div className="card">
            <h3 className="section-title">מיקום השלבים בבית</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              {selected.map((t) => {
                const m = STAGE_META[t];
                const p = placementOf(t);
                const ir = p.inRoom;
                return (
                  <div key={t} className="acc" data-stage={t}>
                    <button type="button" className="acc-head" aria-expanded={openStage === t} data-testid={`place-${t}`} onClick={() => setOpenStage(openStage === t ? null : t)}>
                      <span style={{ flex: 1 }}>{m.emoji} {m.title}</span>
                      <span className="acc-sub">{roomLabel(p.room)} · {hotspotDef(p.room, p.hotspot).label} · {p.mode === 'inroom' ? 'חידה בחדר' : 'מיני־משחק'}{readiness.errors.some((e) => e.stage === t && e.step === 2) ? ' · ⚠️' : ''}</span>
                      <span aria-hidden="true">{openStage === t ? '▲' : '▼'}</span>
                    </button>
                    {openStage === t && (<div className="acc-body">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <button type="button" className={`btn ${p.mode === 'overlay' ? 'btn-teal' : 'btn-ghost'}`} aria-pressed={p.mode === 'overlay'} onClick={() => patchPlacement(t, { mode: 'overlay' })}>🎮 מיני־משחק</button>
                      <button type="button" className={`btn ${p.mode === 'inroom' ? 'btn-teal' : 'btn-ghost'}`} aria-pressed={p.mode === 'inroom'} onClick={() => patchPlacement(t, { mode: 'inroom' })}>🔍 חידה בחדר</button>
                    </div>
                    <div className="world-row">
                      <SelectField testId={`room-${t}`} label="חדר" value={p.room} options={roomOptions} onChange={(v) => patchPlacement(t, { room: v as RoomId })} />
                      <SelectField testId={`hotspot-${t}`} label="חפץ" value={p.hotspot} options={hotspotOptions(p.room, 'stage', t, p.hotspot)} onChange={(v) => patchPlacement(t, { hotspot: v })} />
                      <SelectField label="פריט שמקבלים בסיום השלב" value={p.givesItem ?? ''} options={itemOptions} onChange={(v) => patchPlacement(t, { givesItem: v || undefined })} />
                    </div>
                    {spotChips(p.room, 'stage', t, p.hotspot)}
                    {spotWarning(p.room, p.hotspot, 'stage', t)}
                    {p.mode === 'inroom' && (
                      <div style={{ marginTop: 6 }}>
                        <SelectField
                          label="סוג החידה בחדר"
                          value={ir?.kind ?? 'riddle'}
                          options={[
                            { value: 'riddle', label: '❓ חידת שאלה (בחירה מתוך 4)' },
                            { value: 'code', label: '🔢 מנעול קוד (הקוד נמצא על פתק בבית)' },
                            { value: 'search', label: '🔍 חיפוש (מוצאים מה שמסתתר)' },
                          ]}
                          onChange={(v) => patchInRoom(t, { kind: v as InRoomPuzzle['kind'] })}
                        />
                        <TextAreaField label="טקסט החידה שמופיע ליד החפץ" value={ir?.prompt ?? ''} onChange={(v) => patchInRoom(t, { prompt: v })} />
                        {ir?.kind === 'code' && (
                          <TextField label={`הקוד (${CODE_MIN}–${CODE_MAX} ספרות — המנעול יציג בדיוק את מספר הספרות הזה)`} value={ir?.code ?? ''} onChange={(v) => patchInRoom(t, { code: v.replace(/\D/g, '').slice(0, CODE_MAX) })} />
                        )}
                        {ir?.kind === 'riddle' && (
                          <>
                            {[0, 1, 2, 3].map((oi) => (
                              <TextField key={oi} label={`אפשרות ${oi + 1}${oi === (ir?.correctIndex ?? 0) ? ' ✓ (הנכונה)' : ''}`} value={ir?.options?.[oi] ?? ''} onChange={(v) => { const options = [0, 1, 2, 3].map((k) => ir?.options?.[k] ?? ''); options[oi] = v; patchInRoom(t, { options }); }} />
                            ))}
                            <p className="muted">אפשר להשאיר אפשרויות ריקות — הן לא יוצגו לשחקנים. נדרשות לפחות 2 אפשרויות מלאות.</p>
                            <SelectField label="התשובה הנכונה" value={String(ir?.correctIndex ?? 0)} options={[0, 1, 2, 3].map((i) => ({ value: String(i), label: `אפשרות ${i + 1}` }))} onChange={(v) => patchInRoom(t, { correctIndex: Number(v) })} />
                          </>
                        )}
                        <TextField label="טקסט הצלחה" value={ir?.successText ?? ''} onChange={(v) => patchInRoom(t, { successText: v })} />
                        <button type="button" className="btn btn-plum" data-testid={`preview-${t}`} onClick={() => setPreview(t)}>👁 תצוגה מקדימה של החידה בחדר</button>
                      </div>
                    )}
                    </div>)}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="card">
            <h3 className="section-title">🧺 פריטים נסתרים בבית (לא חובה)</h3>
            <p className="muted">חפץ שאפשר לחפש בו ולמצוא פריט — למשל פתק עם קוד על המקרר. עד 3 פריטים.</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {world.pickups.map((pk, i) => (
                <div key={pk.id} style={{ borderTop: '2px dashed var(--wood)', paddingTop: 10 }}>
                  <div className="world-row">
                    <SelectField label="חדר" value={pk.room} options={roomOptions} onChange={(v) => { const room = v as RoomId; const free = firstFreeHotspot(room, takenExcept('pickup', pk.id)); const list = [...world.pickups]; list[i] = { ...pk, room, hotspot: free && free.room === room ? free.hotspot : (ROOMS.find((r) => r.id === room)?.hotspots[0]?.id ?? pk.hotspot) }; patchWorld({ pickups: list }); }} />
                    <SelectField label="חפץ" value={pk.hotspot} options={hotspotOptions(pk.room, 'pickup', pk.id, pk.hotspot)} onChange={(v) => { const list = [...world.pickups]; list[i] = { ...pk, hotspot: v }; patchWorld({ pickups: list }); }} />
                    <SelectField label="הפריט שמוצאים" value={pk.itemId} options={itemOptions.filter((o) => o.value !== '')} onChange={(v) => { const list = [...world.pickups]; list[i] = { ...pk, itemId: v }; patchWorld({ pickups: list }); }} />
                  </div>
                  {spotChips(pk.room, 'pickup', pk.id, pk.hotspot)}
                  {spotWarning(pk.room, pk.hotspot, 'pickup', pk.id)}
                  <TextField label="טקסט שמוצג כשמוצאים" value={pk.foundText} onChange={(v) => { const list = [...world.pickups]; list[i] = { ...pk, foundText: v }; patchWorld({ pickups: list }); }} />
                  <button type="button" className="btn btn-ghost" onClick={() => patchWorld({ pickups: world.pickups.filter((_, j) => j !== i) })}>✕ הסרת הפריט</button>
                </div>
              ))}
              {world.pickups.length < 3 && (
                <button type="button" className="btn btn-teal" onClick={() => {
                  const free = firstFreeHotspot('kitchen', new Set(uses.map((u) => u.key))) ?? { room: 'kitchen' as RoomId, hotspot: 'fridge' };
                  const np: WorldPickup = { id: `pickup-${Date.now()}`, room: free.room, hotspot: free.hotspot, itemId: 'code-note', foundText: '' };
                  patchWorld({ pickups: [...world.pickups, np] });
                }}>+ הוספת פריט נסתר</button>
              )}
            </div>
          </div>

          <div className="card">
            <h3 className="section-title">🔐 היעד הסופי</h3>
            <div className="world-row">
              <SelectField label="חדר" value={world.finalTarget.room} options={roomOptions} onChange={(v) => { const room = v as RoomId; const free = firstFreeHotspot(room, takenExcept('final', 'final')); patchWorld({ finalTarget: { ...world.finalTarget, room, hotspot: free && free.room === room ? free.hotspot : (ROOMS.find((r) => r.id === room)?.hotspots[0]?.id ?? world.finalTarget.hotspot) } }); }} />
              <SelectField label="חפץ" value={world.finalTarget.hotspot} options={hotspotOptions(world.finalTarget.room, 'final', 'final', world.finalTarget.hotspot)} onChange={(v) => patchWorld({ finalTarget: { ...world.finalTarget, hotspot: v } })} />
              <SelectField label="פריט נדרש לפתיחה" value={world.finalTarget.requiresItem ?? ''} options={itemOptions} onChange={(v) => patchWorld({ finalTarget: { ...world.finalTarget, requiresItem: v || undefined } })} />
            </div>
            {spotChips(world.finalTarget.room, 'final', 'final', world.finalTarget.hotspot)}
            {spotWarning(world.finalTarget.room, world.finalTarget.hotspot, 'final', 'final')}
            <TextField label="שם היעד" value={world.finalTarget.label} onChange={(v) => patchWorld({ finalTarget: { ...world.finalTarget, label: v } })} />
            <label className="toggle-row">
              <span>נפתח רק אחרי שכל 5 השלבים הושלמו</span>
              <span className="switch"><input type="checkbox" checked={world.finalTarget.requiresAllStages} onChange={(e) => patchWorld({ finalTarget: { ...world.finalTarget, requiresAllStages: e.target.checked } })} /><span /></span>
            </label>
          </div>
        </>
      )}

      {step === 3 && (
        <>
          <div className="note">⚡ התוכן לדוגמה כבר מלא ופתיר — אפשר לדלג. לעריכה: פתחו חידה אחת בכל פעם.</div>
          {selected.map((t) => {
            const m = STAGE_META[t];
            const content = draft.contents[t] as StageContent & { instructions: string; hints: string[]; answerText: string };
            const Editor = m.Editor;
            const inroom = placementOf(t).mode === 'inroom';
            const open = openStage === t;
            const issues = [...readiness.errors, ...readiness.warnings].filter((e) => e.stage === t && e.step === 3);
            const common = (
              <>
                <TextAreaField label={`הוראות לשחקנים (${NAME_VAR} יוחלף בשם החוגגת)`} value={content.instructions} onChange={(v) => patchContent(t, { ...content, instructions: v })} />
                <StringListField label="רמזים (עד 2)" values={content.hints} onChange={(v) => patchContent(t, { ...content, hints: v.slice(0, 2) })} placeholder="כתבו רמז…" />
                <TextField label="תשובה / עובדה שמוצגת בסוף השלב" value={content.answerText} onChange={(v) => patchContent(t, { ...content, answerText: v })} />
              </>
            );
            return (
              <div className="card acc" key={t} data-stage={t}>
                <button type="button" className="acc-head" aria-expanded={open} data-testid={`content-${t}`} onClick={() => setOpenStage(open ? null : t)}>
                  <span style={{ flex: 1 }}>{m.emoji} {m.title}</span>
                  <span className="acc-sub">{inroom ? 'חידה בחדר' : 'מיני־משחק'}{issues.length ? ` · ⚠️ ${issues.length}` : ' · ✓'}</span>
                  <span aria-hidden="true">{open ? '▲' : '▼'}</span>
                </button>
                {open && (
                  <div className="acc-body">
                    {issues.length ? <ul className="acc-issues">{issues.map((is) => <li key={is.path}>{is.message}</li>)}</ul> : null}
                    {inroom ? (
                      <>
                        <div className="note" data-testid={`inroom-note-${t}`}>🔍 השלב הזה מוגדר כ<strong>חידה בחדר</strong> — השחקנים יראו את החידה שהוגדרה במסך "מיקום בבית", לא את המיני־משחק. <button type="button" className="link-btn" onClick={() => { setOpenStage(t); setStep(2); }}>לעריכת החידה בחדר ←</button></div>
                        {common}
                        <button type="button" className="btn btn-plum" data-testid={`preview-${t}`} onClick={() => setPreview(t)}>👁 תצוגה מקדימה (החידה בחדר)</button>
                        <details className="advanced">
                          <summary>מתקדם: תוכן המיני־משחק (לא פעיל כרגע, נשמר למקרה שתחליפו מצב)</summary>
                          <Editor content={content} onChange={(next: StageContent) => patchContent(t, next)} />
                        </details>
                      </>
                    ) : (
                      <>
                        <Editor content={content} onChange={(next: StageContent) => patchContent(t, next)} />
                        <hr className="divider" />
                        {common}
                        <button type="button" className="btn btn-plum" data-testid={`preview-${t}`} onClick={() => setPreview(t)}>👁 תצוגה מקדימה</button>
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </>
      )}

      {step === 4 && (
        <div className="console">
          <h2 className="section-title" style={{ color: 'inherit' }}>5 · סיום ושיתוף</h2>
          <p>המשחק של <strong>{draft.celebrantName}</strong> · {selected.length} שלבים · {draft.showAnswers ? 'עם הצגת תשובות' : 'בלי הצגת תשובות'}</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {readinessBox('לפני משחק או שיתוף צריך לתקן (הטיוטה עצמה נשמרת בכל מקרה):')}
            <button type="button" className="btn btn-coral btn-big" data-testid="creator-play" disabled={blocked} onClick={() => { const c = ready(); if (c) onPlay(c); }}>▶ שחק עכשיו</button>
            <button type="button" className="btn btn-teal" data-testid="creator-save" disabled={blocked} onClick={() => { const c = ready(); if (!c) return; const r = saveDraft(draft, step); if (r.ok) { onSave(c); setSavedAt(true); setStorageError(null); showToast('נשמר ✓'); } else { setSavedAt(false); setStorageError(SAVE_ERROR_TEXT[r.reason]); showToast('השמירה נכשלה — ראו ההודעה למעלה'); } }}>💾 שמירה</button>
            <button type="button" className="btn btn-mustard" data-testid="creator-share" disabled={blocked || busy} onClick={() => { void copyLink(); }}>{copied ? 'הועתק! ✓' : busy ? 'מכין קישור…' : '🔗 העתקת קישור לשיתוף'}</button>
            {hasRecording(draft) ? <p className="share-note" data-testid="audio-note">🎙️ שימו לב: במשחק יש הקלטה קולית. היא נשמרת במכשיר הזה ובייצוא JSON, אבל <strong>לא עוברת בקישור השיתוף</strong>.</p> : null}
            {shareNote ? <p className="share-note" data-testid="share-note" role="status" style={{ whiteSpace: 'pre-line' }}>{shareNote}</p> : null}
            <button type="button" className="btn btn-green" data-testid="creator-export" disabled={blocked} onClick={downloadJSON}>⬇ ייצוא JSON</button>
            <button type="button" className="btn btn-ghost" onClick={() => setImportOpen(!importOpen)}>⬆ ייבוא JSON {importOpen ? '▲' : '▼'}</button>
            {importOpen && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <label className="btn btn-ghost" style={{ cursor: 'pointer' }}>
                  בחירת קובץ JSON
                  <input type="file" accept="application/json,.json" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files?.[0]; if (f) void f.text().then(applyImport); }} />
                </label>
                <div className="field" style={{ marginBottom: 0 }}>
                  <textarea value={importText} placeholder="או הדביקו כאן JSON…" onChange={(e) => setImportText(e.target.value)} />
                </div>
                <button type="button" className="btn btn-teal" onClick={() => applyImport(importText)}>ייבוא מהטקסט</button>
              </div>
            )}
            {importIssues ? (
              <div className="problem-box" role="alert" data-testid="import-issues">
                <strong>הייבוא נדחה — הטיוטה שלכם לא השתנתה. הבעיות בקובץ:</strong>
                <ul>{importIssues.slice(0, 8).map((is) => <li key={is.path + is.message}>{is.message}{is.path ? <span className="muted" dir="ltr"> ({is.path})</span> : null}</li>)}</ul>
              </div>
            ) : null}
            <p className="share-note" data-testid="privacy-note">🔓 חשוב לדעת: קישור השיתוף מכיל את <strong>כל תוכן המשחק, כולל התשובות</strong>. הוא מקודד כדי להתקצר, לא מוצפן — כל מי שמחזיק בקישור יכול לקרוא אותו. אל תכניסו למשחק מידע שלא הייתם שולחים בהודעה רגילה.</p>
            <button type="button" className="btn btn-ghost" onClick={() => { if (window.confirm('לאפס לתבנית הדוגמה? הטיוטה הנוכחית תוחלף.')) { setDraft(clone(DEMO_CONFIG)); showToast('אופס לדוגמה'); } }}>↩ איפוס לדוגמה</button>
            {!canProceedStages ? <p style={{ margin: 0 }}>יש לבחור בדיוק 5 שלבים בשלב 2 כדי לשחק (נבחרו {selected.length}).</p> : null}
          </div>
        </div>
      )}

      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" className="btn btn-ghost" style={{ flex: 1 }} onClick={() => (step === 0 ? onBack() : setStep(step - 1))}>{step === 0 ? '🏠 חזרה הביתה' : '← הקודם'}</button>
        {step < 4 && (
          <button type="button" className="btn btn-teal" style={{ flex: 2 }} disabled={step === 1 && !canProceedStages} onClick={() => setStep(step + 1)}>
            {step === 3 ? 'דלגו / המשיכו לסיום →' : 'הבא →'}
          </button>
        )}
      </div>
      {step === 1 && !canProceedStages ? <p style={{ color: '#FFD97A', fontWeight: 700, textAlign: 'center', margin: 0 }}>בחרו עוד {5 - selected.length} שלבים כדי להמשיך</p> : null}

      {preview && (() => {
        const PreviewPlayer = STAGE_META[preview].Player;
        const pp = placementOf(preview);
        const previewApi = { addPoints: () => undefined, finish: () => { setPreview(null); showToast('התצוגה הסתיימה'); }, feedback: (kind: 'good' | 'bad') => feedbackBuzz(kind) };
        return (
          <div className="modal-overlay" role="dialog" aria-modal="true" aria-label={`תצוגה מקדימה: ${STAGE_META[preview].title}`} data-testid="preview-modal" onKeyDown={(e) => { if (e.key === 'Escape') setPreview(null); }}>
            <div className="modal-frame pop-in">
              <Clapper />
              <div className="modal-frame-body">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <strong>👁 תצוגה מקדימה · {STAGE_META[preview].title}</strong>
                  <button type="button" className="icon-btn" aria-label="סגירת התצוגה המקדימה" autoFocus onClick={() => setPreview(null)}>✕</button>
                </div>
                {pp.mode === 'inroom' ? (
                  /* the SAME component and the SAME sanitised puzzle the player gets (QA-06) */
                  <InRoomPuzzleView
                    puzzle={deepFill(sanitizeInRoom(pp.inRoom), draft.celebrantName)}
                    hotspotLabel={hotspotDef(pp.room, pp.hotspot).label}
                    roomLabel={roomLabel(pp.room)}
                    api={previewApi}
                  />
                ) : (
                  <PreviewPlayer content={deepFill(draft.contents[preview], draft.celebrantName)} celebrantName={draft.celebrantName} api={previewApi} />
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {toast ? <div className="toast pop-in" role="status">{toast}</div> : null}
    </div>
  );
}
