import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { GameConfig, InRoomPuzzle, RoomId, ShowConfig, StageContent, StagePlacement, StageType, WorldConfig, WorldPickup } from '../types';
import { STAGE_ORDER_ALL } from '../types';
import { DEMO_CONFIG } from '../demo';
import {
  CODE_MAX, CODE_MIN, SAVE_ERROR_TEXT, SHARE_LINK_SAFE_LENGTH, defaultWorld, encodeConfig, exportJSON,
  firstFreeHotspot, hasRecording, normalizeConfig, parseImportedDetailed, sanitizeInRoom, saveDraft, spotKey, spotUses, stripHeavy,
  setDraftFlush,
} from '../store';
import type { SpotUse } from '../store';
import { NAME_VAR, checkReadiness, deepFill, hasDemoMarker, stageStatus } from '../validation';
import type { Issue } from '../validation';
import InRoomPuzzleView from './InRoomPuzzle';
import { ROOMS, ROOM_MAP, hotspotDef, roomLabel } from '../world/catalog';
import { compressImageSource, needsCompression } from '../lib/image';
import { STAGE_META } from '../stages/registry';
import { StringListField, TextAreaField, TextField } from './ui';
import { feedbackBuzz } from '../lib/device';
import HouseMap, { pinClass } from './creator/HouseMap';
import type { MapPin } from './creator/HouseMap';
import { StageArt } from './creator/art';
import { Icon } from '../ui/icons';
import { Chest } from '../show/art';
import { DEFAULT_PRIZES, PRIZE_MAX, TIER_META } from '../show/engine';
import '../show/show.css';
import '../world/world-ui.css';
import './creator/creator.css';

const STEPS = ['פרטים', 'בחירת שלבים', 'מיקום בבית', 'תוכן', 'סיום ושיתוף'];
/** One-word names for the step rail (the full names wrapped to two lines on a phone). */
const STEP_SHORT = ['פרטים', 'שלבים', 'בבית', 'תוכן', 'סיום'];
const STEP_HEAD: { title: string; sub: string }[] = [
  { title: 'למי בונים את המשחק?', sub: 'כותבים שם — וכל השאר כבר מוכן, ואפשר לשנות אחר כך.' },
  { title: 'בחרו 5 משחקונים', sub: 'כל אחד מגיע עם תוכן לדוגמה. סדר הבחירה הוא סדר המשחק.' },
  { title: 'איפה זה מסתתר בבית?', sub: 'כל שלב יושב על חפץ. בחרו מה למקם, הקישו על חדר — ואז על חפץ.' },
  { title: 'הופכים את זה לאישי', sub: 'פותחים שלב אחד בכל פעם ומחליפים רק מה שרוצים.' },
  { title: '', sub: '' },
];
type PieceKind = SpotUse['kind'];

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

const Chevron = () => (<svg className="cr-chev" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 9l6 6 6-6" /></svg>);
const Arrow = ({ dir }: { dir: 'fwd' | 'back' }) => (<svg className={`cr-arrow cr-arrow-${dir}`} viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M19 12H5M11 6l-6 6 6 6" /></svg>);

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
  /** placement screen: the open hidden item (its id) or 'final' — never together with an open stage */
  const [openExtra, setOpenExtra] = useState<string | null>(null);
  /** placement screen: the room shown under the map; null = follow the piece being placed */
  const [mapRoom, setMapRoom] = useState<RoomId | null>(null);
  const [importIssues, setImportIssues] = useState<Issue[] | null>(null);
  const titleRef = useRef<HTMLDivElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const setStep = (n: number, reveal?: string) => {
    setStepRaw(n);
    // land at the top of the new screen with focus on its title (keyboard / screen-reader order)
    window.requestAnimationFrame(() => {
      window.scrollTo({ top: 0 }); titleRef.current?.focus();
      if (!reveal) return;
      // …then bring the thing that needs attention into view (focus stays on the title)
      window.setTimeout(() => {
        const el = rootRef.current?.querySelector<HTMLElement>(reveal);
        if (!el) return;
        el.scrollIntoView({ block: 'center' });
        el.classList.add('cr-flash');
        window.setTimeout(() => el.classList.remove('cr-flash'), 1800);
      }, 60);
    });
  };
  const [savedAt, setSavedAt] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef(0);
  const [copied, setCopied] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [preview, setPreview] = useState<StageType | null>(null);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** the director tried to leave step 1 without a name */
  const [nameTried, setNameTried] = useState(false);
  const nameWarned = hasDemoMarker(draft.celebrantName);
  /** opened from a file (file://): a copied link would point at the director's own disk */
  const isFile = typeof window !== 'undefined' && window.location.protocol === 'file:';
  const firstRender = useRef(true);

  const showToast = (msg: string) => {
    window.clearTimeout(toastTimer.current);
    setToast(msg);
    toastTimer.current = window.setTimeout(() => setToast(null), 2600);
  };

  // AUTO-SAVE: debounce 600ms on any draft change
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    // The DRAFT is saved in whatever state it is (4 stages, no name…) together with the wizard step (QA-01).
    const write = () => {
      window.clearTimeout(id); setDraftFlush(null); const r = saveDraft(draft, step);
      setSavedAt(r.ok); // "נשמר" only after the write succeeded
      setStorageError(r.ok ? null : SAVE_ERROR_TEXT[r.reason]);
    };
    const id = window.setTimeout(write, 600);
    // leaving the page or the screen before that writes at once
    setDraftFlush(write); window.addEventListener('pagehide', write);
    return () => { window.clearTimeout(id); window.removeEventListener('pagehide', write); };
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
    } else showToast('כבר נבחרו 5 — הסירו משחקון אחד כדי להחליף');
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
  const takenExcept = (kind: PieceKind, id: string): Set<string> =>
    new Set(uses.filter((u) => !(u.kind === kind && u.id === id)).map((u) => u.key));
  const ownerOf = (room: RoomId, hotspot: string, kind: PieceKind, id: string): string | null =>
    uses.find((u) => u.key === spotKey(room, hotspot) && !(u.kind === kind && u.id === id))?.owner ?? null;
  const readiness = checkReadiness(draft);
  const blocked = readiness.errors.length > 0;
  const nameError = draft.celebrantName.trim() === '' ? 'צריך לכתוב שם כדי לשחק או לשתף (הטיוטה נשמרת גם בלי שם).' : null;
  const jumpTo = (is: Issue) => {
    let reveal: string | undefined;
    if (is.stage) { setOpenStage(is.stage); setOpenExtra(null); setMapRoom(null); reveal = `[data-stage="${is.stage}"]`; }
    else if (is.path.startsWith('world.finalTarget')) { setOpenStage(null); setOpenExtra('final'); setMapRoom(null); reveal = '[data-piece="final"]'; }
    else if (is.path.startsWith('world.pickups.')) {
      const pk = world.pickups[Number(is.path.split('.')[2])];
      if (pk) { setOpenStage(null); setOpenExtra(pk.id); setMapRoom(null); reveal = `[data-piece="${pk.id}"]`; }
    } else if (is.path === 'world.goal') reveal = '[data-field="goal"]';
    else if (is.path === 'celebrantName') reveal = '[data-testid="name-input"]';
    setStep(is.step, reveal);
  };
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
        <div className="ok-box" role="status" data-testid="ready-ok">המשחק פתיר ומוכן: 5 שלבים שונים, כל חפץ פנוי, ויש דרך לפתוח את היעד הסופי.</div>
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
  const hotspotOptions = (room: RoomId, kind: PieceKind, id: string, current: string) =>
    (ROOMS.find((r) => r.id === room)?.hotspots ?? []).map((h) => {
      const owner = ownerOf(room, h.id, kind, id);
      return { value: h.id, label: owner ? `${h.label} — תפוס (${owner})` : `${h.emoji} ${h.label}`, disabled: !!owner && h.id !== current };
    });
  const spotWarning = (room: RoomId, hotspot: string, kind: PieceKind, id: string) => {
    const owner = ownerOf(room, hotspot, kind, id);
    return owner ? <p className="spot-conflict" role="alert">החפץ הזה כבר תפוס על ידי {owner} — בחרו חפץ אחר.</p> : null;
  };

  /* ---- v11 placement screen: "pieces" (5 stages, hidden items, final target) on the house map ---- */
  /** Put a piece on an exact (room, object). The caller has already checked the object is free. */
  const putPiece = (kind: PieceKind, id: string, room: RoomId, hotspot: string) => {
    if (kind === 'stage') patchWorld({ placements: { ...world.placements, [id]: { ...placementOf(id as StageType), room, hotspot } } });
    else if (kind === 'pickup') patchWorld({ pickups: world.pickups.map((pk) => (pk.id === id ? { ...pk, room, hotspot } : pk)) });
    else patchWorld({ finalTarget: { ...world.finalTarget, room, hotspot } });
  };
  const pieceLabel = (u: { kind: PieceKind; id: string }): string => {
    if (u.kind === 'stage') return `שלב ${selected.indexOf(u.id as StageType) + 1} · ${STAGE_META[u.id as StageType].title}`;
    if (u.kind === 'final') return `היעד הסופי · ${world.finalTarget.label}`;
    const pk = world.pickups.find((p) => p.id === u.id);
    return `פריט נסתר · ${pk ? world.items[pk.itemId]?.label ?? '' : ''}`;
  };
  const pinLabel = (u: { kind: PieceKind; id: string }): string =>
    u.kind === 'stage' ? String(selected.indexOf(u.id as StageType) + 1) : u.kind === 'final' ? 'יעד' : 'פריט';
  const active: { kind: PieceKind; id: string } | null =
    openStage && selected.includes(openStage) ? { kind: 'stage', id: openStage }
      : openExtra === 'final' ? { kind: 'final', id: 'final' }
        : openExtra && world.pickups.some((p) => p.id === openExtra) ? { kind: 'pickup', id: openExtra } : null;
  /** what is drawn inside the round pin: a number for a stage, an icon for an item / the final target */
  const pinMark = (u: { kind: PieceKind; id: string }): ReactNode =>
    u.kind === 'stage' ? pinLabel(u) : <Icon name={u.kind === 'final' ? 'lock' : 'bag'} size={15} />;
  const isActive = (u: { kind: PieceKind; id: string }) => !!active && active.kind === u.kind && active.id === u.id;
  const activeUse = active ? uses.find(isActive) ?? null : null;
  const viewRoom: RoomId | null = mapRoom ?? (activeUse?.room as RoomId | undefined) ?? null;
  const selectPiece = (kind: PieceKind, id: string) => {
    if (kind === 'stage') { setOpenStage(id as StageType); setOpenExtra(null); } else { setOpenStage(null); setOpenExtra(id); }
    setMapRoom(null);
  };
  const togglePiece = (kind: PieceKind, id: string) => {
    if (isActive({ kind, id })) { setOpenStage(null); setOpenExtra(null); } else selectPiece(kind, id);
    setMapRoom(null);
  };
  /** A tap on an object: a free one receives the piece being placed, a taken one picks its occupant up. */
  const tapSpot = (room: RoomId, hotspot: string) => {
    const occupant = uses.find((u) => u.key === spotKey(room, hotspot) && !isActive(u));
    if (occupant) { selectPiece(occupant.kind, occupant.id); showToast(`נבחר: ${pieceLabel(occupant)} — הקישו על חפץ פנוי כדי להעביר`); return; }
    if (!active) { showToast('בחרו קודם מה למקם: שלב, פריט נסתר או היעד הסופי'); return; }
    if (activeUse && activeUse.key === spotKey(room, hotspot)) return;
    putPiece(active.kind, active.id, room, hotspot);
    setMapRoom(null);
    showToast(`${pieceLabel(active).split(' · ')[0]} עבר אל ${roomLabel(room)} · ${hotspotDef(room, hotspot).label} ✓`);
  };
  /** Chips showing every object of the room: free (tap to move here) / taken / mine. */
  const spotChips = (room: RoomId, kind: PieceKind, id: string, current: string) => (
    <div className="spot-chips" role="group" aria-label="חפצים בחדר">
      {(ROOMS.find((r) => r.id === room)?.hotspots ?? []).map((h) => {
        const owner = ownerOf(room, h.id, kind, id);
        const cls = h.id === current ? (owner ? 'clash' : 'mine') : owner ? 'taken' : 'free';
        return (
          <button type="button" key={h.id} className={`spot-chip ${cls}`} title={owner ?? 'פנוי'} aria-pressed={h.id === current} disabled={!!owner && h.id !== current}
            onClick={() => { if (h.id !== current) putPiece(kind, id, room, h.id); }}>
            <span aria-hidden="true">{h.emoji}</span> {h.label}{owner ? ` · ${owner}` : ''}
          </button>
        );
      })}
    </div>
  );
  const where = (room: RoomId, hotspot: string) => `${roomLabel(room)} · ${hotspotDef(room, hotspot).label}`;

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
    if (hasDemoMarker(draft.celebrantName) && !window.confirm(`שם החוגגת עדיין "${draft.celebrantName.trim()}" (שם הדוגמה). לשתף בכל זאת?`)) { jumpTo({ path: 'celebrantName', message: '', step: 0 }); return; }
    if (isFile && !window.confirm('המשחק נפתח מקובץ במחשב, ולכן הקישור שיועתק לא יעבוד אצל אחרים. מומלץ לייצא קובץ JSON או להעלות את האתר לאחסון. להעתיק בכל זאת?')) return;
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
      if (hasRecording(base)) notes.push('ההקלטה הקולית לא עוברת בקישור — היא נשמרת רק במכשיר הזה ובקובץ JSON. מי שיפתח את הקישור ישמע הקראה אוטומטית של הטקסט. כדי להעביר גם את ההקלטה, שלחו את קובץ ה־JSON ("ייצוא JSON").');
      const link = `${window.location.origin}${window.location.pathname}#g=${encodeConfig(stripHeavy(base))}`;
      if (link.length > SHARE_LINK_SAFE_LENGTH) {
        notes.push(`הקישור ארוך מאוד (${Math.round(link.length / 1000)} אלף תווים) ועלול להיחתך בוואטסאפ. הקטינו או הסירו את התמונה, או שלחו קובץ JSON במקום.`);
      }
      setShareNote(notes.length ? notes.join('\n') : null);
      try {
        await navigator.clipboard.writeText(link);
        setCopied(true); showToast('הקישור הועתק!'); window.setTimeout(() => setCopied(false), 2000);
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

  /* ---- small shared pieces of the screens ---- */
  const stepLocked = (i: number) => i > 1 && !canProceedStages && step <= 1; // same gate as the "next" button
  const head = STEP_HEAD[step];
  const setPrize = (k: keyof ShowConfig, v: string) => {
    const show: ShowConfig = { ...draft.show, [k]: v };
    if (!v) delete show[k];
    const next: GameConfig = { ...draft, show };
    if (!Object.keys(show).length) delete next.show; // an untouched game keeps its id and its link
    setDraft(next);
  };
  const pins: MapPin[] = uses.map((u) => ({ use: u, label: pinMark(u), title: pieceLabel(u) }));
  const roomsUsed = new Set(uses.filter((u) => u.kind === 'stage').map((u) => u.room)).size;
  const displayName = draft.celebrantName.trim();
  const missing = 5 - selected.length;
  const accHead = (o: { open: boolean; testId?: string; onClick: () => void; lead: ReactNode; title: ReactNode; sub: ReactNode }) => (
    <button type="button" className="acc-head" aria-expanded={o.open} data-testid={o.testId} onClick={o.onClick}>
      {o.lead}
      <span className="acc-text"><span className="acc-title">{o.title}</span><span className="acc-sub">{o.sub}</span></span>
      <Chevron />
    </button>
  );

  return (
    <div className="cr wide" ref={rootRef}>
      <header className="stepper">
        <div className="cr-topline">
          <strong className="cr-title" ref={titleRef} tabIndex={-1} data-testid="creator-title">במאי · {STEPS[step]}</strong>
          <span className={`autosave-status${storageError ? ' failed' : ''}`} role="status">{savedAt ? <><Icon name="check" size={15} /> נשמר<span className="autosave-long"> אוטומטית</span></> : storageError ? 'השמירה נכשלה' : null}</span>
        </div>
        <ol className="stepper-steps" aria-label="שלבי הבנייה">
          {STEP_SHORT.map((s, i) => (
            <li key={s} className={`stepper-step${i === step ? ' active' : ''}${i < step ? ' done' : ''}`}>
              <button type="button" disabled={stepLocked(i)} aria-current={i === step ? 'step' : undefined} aria-label={`מעבר אל ${i + 1}: ${STEPS[i]}`} onClick={() => { if (i !== step) setStep(i); }}>
                <span className="stepper-dot" aria-hidden="true">{i < step ? <Icon name="check" size={16} /> : i + 1}</span>
                <span className="stepper-label" aria-hidden="true">{s}</span>
              </button>
            </li>
          ))}
        </ol>
      </header>

      {storageError ? (
        <div className="app-banner app-banner-error" role="alert" data-testid="storage-error">
          <span>{storageError}</span>
          <button type="button" className="btn btn-coral" onClick={downloadJSON}>ייצוא JSON עכשיו</button>
        </div>
      ) : null}

      <div className={`cr-body cr-step-${step}`} key={step}>
        {head.title ? (
          <div className="cr-hero">
            <h2>{head.title}</h2>
            <p>{head.sub}</p>
          </div>
        ) : null}
        {step === 2 && blocked ? readinessBox('צריך לתקן לפני שאפשר לשחק:') : null}

        {step === 0 && (
          <>
            <div className="card">
              <div className="cr-name">
                <TextField label="שם כלת בת המצווה" value={draft.celebrantName} onChange={(v) => setDraft({ ...draft, celebrantName: v })} placeholder="למשל: ערבה" error={nameError} testId="name-input" />
                {nameTried && nameError ? <p className="field-error" role="alert" data-testid="name-required">צריך שם כדי להמשיך</p> : null}
                {nameWarned ? <p className="muted" data-testid="name-demo-hint">זה שם לדוגמה — החליפו אותו בשם החוגגת לפני השיתוף.</p> : null}
              </div>
              <label className="toggle-row">
                <span className="cr-toggle-text">הצגת התשובה הנכונה בסוף כל שלב<small>כך לומדים עוד משהו עליה גם כשטועים</small></span>
                <span className="switch"><input type="checkbox" checked={draft.showAnswers} onChange={(e) => setDraft({ ...draft, showAnswers: e.target.checked })} /><span /></span>
              </label>
            </div>
            <div className="quick-path">
              <div className="quick-path-text">
                <strong>מסלול מהיר</strong>
                <p>כתבו שם — והתבנית המוכנה (5 חידות, מיקומים, תיק ויעד סופי) כבר פתירה. אחר כך אפשר לחזור ולהחליף פרטים אישיים, חידה אחת בכל פעם.</p>
              </div>
              <button type="button" className="btn btn-teal" data-testid="quick-path" disabled={!!nameError} onClick={() => setStep(4)}>דלגו ישר לסיום ולמשחק</button>
            </div>
            <ol className="cr-ahead" aria-label="מה מחכה בהמשך">
              <li><Icon name="list" size={20} />בוחרים 5 משחקונים</li>
              <li><Icon name="home" size={20} />ממקמים אותם בבית</li>
              <li><Icon name="pencil" size={20} />מתאימים אישית</li>
              <li><Icon name="share" size={20} />שולחים קישור</li>
            </ol>
          </>
        )}

        {step === 1 && (
          <>
            <div className="stage-picker-grid">
              {STAGE_ORDER_ALL.map((t) => {
                const m = STAGE_META[t]; const idx = selected.indexOf(t); const isSel = idx >= 0;
                const full = !isSel && selected.length >= 5;
                return (
                  <button type="button" key={t} className={`gallery-card${isSel ? ' selected' : ''}${full ? ' full' : ''}`} aria-pressed={isSel} onClick={() => toggleStage(t)}>
                    <StageArt type={t} />
                    <span className="gallery-body">
                      <span className="stage-picker-title">{m.title}</span>
                      <span className="stage-picker-tagline">{m.tagline}</span>
                    </span>
                    <span className="stage-picker-badge" aria-hidden="true">{isSel ? idx + 1 : full ? '' : '+'}</span>
                  </button>
                );
              })}
            </div>
            {selected.length > 0 && (
              <div className="card">
                <h3 className="section-title">סדר השלבים במשחק</h3>
                <p className="muted">השחקנים יכולים לפתור בכל סדר שירצו — זה הסדר שבו השלבים מוצגים.</p>
                <div className="selected-list">
                  {selected.map((t, i) => (
                    <div className="selected-row" key={t}>
                      <span className={`cr-num tone-${t}`}>{i + 1}</span>
                      <span className="selected-name"><span aria-hidden="true">{STAGE_META[t].emoji}</span> {STAGE_META[t].title}</span>
                      <button type="button" className="icon-btn" aria-label="למעלה" disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                      <button type="button" className="icon-btn" aria-label="למטה" disabled={i === selected.length - 1} onClick={() => move(i, 1)}>↓</button>
                      <button type="button" className="icon-btn icon-btn-remove" aria-label="הסרה" onClick={() => toggleStage(t)}>✕</button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {step === 2 && (
          <>
            <section className="card cr-mapcard" aria-label="מפת הבית">
              <div className="cr-pieces" role="group" aria-label="מה ממקמים?">
                <span className="cr-cap" aria-hidden="true">מה ממקמים?</span>
                {uses.map((u) => (
                  <button type="button" key={`${u.kind}:${u.id}`} data-testid={`piece-${u.id}`} className={`cr-piece${isActive(u) ? ' on' : ''}`} aria-pressed={isActive(u)} aria-label={pieceLabel(u)} onClick={() => togglePiece(u.kind, u.id)}>
                    <span className={`cr-pin ${pinClass(u.kind)}`}>{pinMark(u)}</span>
                    <span className="cr-piece-emoji" aria-hidden="true">{u.kind === 'stage' ? STAGE_META[u.id as StageType].emoji : u.kind === 'final' ? 'יעד' : 'פריט'}</span>
                  </button>
                ))}
              </div>
              <HouseMap pins={pins} activeKey={active ? `${active.kind}:${active.id}` : null} room={viewRoom} onRoom={(r) => setMapRoom(!active && r === mapRoom ? null : r)} />
              {viewRoom ? (<div className="cr-roompanel" data-testid="room-panel">
                <div className="cr-roompanel-head">
                  <strong><span aria-hidden="true">{ROOM_MAP[viewRoom].emoji}</span> {ROOM_MAP[viewRoom].label}</strong>
                  <span className="cr-roompanel-hint" role="status">
                    {active ? <>ממקמים: <b>{pieceLabel(active)}</b> — הקישו על חפץ פנוי</> : 'הקישו על חפץ תפוס כדי לבחור אותו ולהעביר'}
                  </span>
                </div>
                <div className="cr-spots">
                  {ROOM_MAP[viewRoom].hotspots.map((h) => {
                    const here = uses.filter((u) => u.key === spotKey(viewRoom, h.id));
                    const mine = here.some(isActive); const other = here.find((u) => !isActive(u));
                    const cls = mine ? (other ? 'clash' : 'mine') : other ? 'taken' : 'free';
                    return (
                      <button type="button" key={h.id} data-testid={`map-spot-${viewRoom}-${h.id}`} className={`cr-spot ${cls}`} aria-pressed={mine}
                        aria-label={`${h.label} — ${here.length ? here.map(pieceLabel).join(', ') : 'פנוי'}`} onClick={() => tapSpot(viewRoom, h.id)}>
                        <span className="cr-spot-emoji" aria-hidden="true">{h.emoji}</span>
                        <span className="cr-spot-name">{h.label}</span>
                        {here.map((u) => <span key={`${u.kind}:${u.id}`} className={`cr-pin ${pinClass(u.kind)}`}>{pinMark(u)}</span>)}
                      </button>
                    );
                  })}
                </div>
              </div>) : <p className="cr-maphint">הקישו על חדר כדי לראות את החפצים שבו, או בחרו למעלה מה למקם.</p>}
            </section>

            <div className="cr-col">
            <section className="card cr-list">
              <div className="cr-sec">
                <h3 className="section-title">השלבים במסלול</h3>
                <span className="cr-sec-sum">{selected.length} שלבים · {roomsUsed} חדרים</span>
              </div>
              {selected.map((t, i) => {
                const m = STAGE_META[t];
                const p = placementOf(t);
                const ir = p.inRoom;
                const open = openStage === t;
                const gives = p.givesItem ? world.items[p.givesItem] : null;
                const bad = readiness.errors.some((e) => e.stage === t && e.step === 2);
                return (
                  <div key={t} className={`acc${open ? ' open' : ''}`} data-stage={t}>
                    {accHead({
                      open, testId: `place-${t}`, onClick: () => togglePiece('stage', t),
                      lead: <span className="cr-lead"><StageArt type={t} /><span className="cr-pin cr-pin-stage">{i + 1}</span></span>,
                      title: m.title,
                      sub: <><span className="cr-where">{where(p.room, p.hotspot)}</span><span className="cr-tags"><span className="cr-tag">{p.mode === 'inroom' ? 'חידה בחדר' : 'מיני־משחק'}</span>{gives ? <span className="cr-tag">נותן: {gives.emoji} {gives.label}</span> : null}{bad ? <span className="cr-tag bad">דורש תיקון</span> : null}</span></>,
                    })}
                    {open && (<div className="acc-body">
                      <div className="cr-seg" role="group" aria-label="איך פותרים את השלב?">
                        <button type="button" className={`btn ${p.mode === 'overlay' ? 'btn-teal' : 'btn-ghost'}`} aria-pressed={p.mode === 'overlay'} onClick={() => patchPlacement(t, { mode: 'overlay' })}>מיני־משחק</button>
                        <button type="button" className={`btn ${p.mode === 'inroom' ? 'btn-teal' : 'btn-ghost'}`} aria-pressed={p.mode === 'inroom'} onClick={() => patchPlacement(t, { mode: 'inroom' })}>חידה בחדר</button>
                      </div>
                      <p className="muted cr-seg-note">{p.mode === 'inroom' ? 'פותרים ליד החפץ עצמו: שאלה, מנעול קוד או חיפוש.' : `המשחקון "${m.title}" נפתח כשמגיעים לחפץ.`}</p>
                      <div className="world-row">
                        <SelectField testId={`room-${t}`} label="חדר" value={p.room} options={roomOptions} onChange={(v) => patchPlacement(t, { room: v as RoomId })} />
                        <SelectField testId={`hotspot-${t}`} label="חפץ" value={p.hotspot} options={hotspotOptions(p.room, 'stage', t, p.hotspot)} onChange={(v) => patchPlacement(t, { hotspot: v })} />
                      </div>
                      {spotChips(p.room, 'stage', t, p.hotspot)}
                      {spotWarning(p.room, p.hotspot, 'stage', t)}
                      <SelectField label="פריט שמקבלים בסיום השלב" value={p.givesItem ?? ''} options={itemOptions} onChange={(v) => patchPlacement(t, { givesItem: v || undefined })} />
                      {p.mode === 'inroom' && (
                        <div className="cr-inroom">
                          <SelectField
                            label="סוג החידה בחדר"
                            value={ir?.kind ?? 'riddle'}
                            options={[
                              { value: 'riddle', label: 'חידת שאלה (בחירה מתוך 4)' },
                              { value: 'code', label: 'מנעול קוד (הקוד נמצא על פתק בבית)' },
                              { value: 'search', label: 'חיפוש (מוצאים מה שמסתתר)' },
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
                              <SelectField label="התשובה הנכונה" value={String(ir?.correctIndex ?? 0)} options={[0, 1, 2, 3].map((k) => ({ value: String(k), label: `אפשרות ${k + 1}` }))} onChange={(v) => patchInRoom(t, { correctIndex: Number(v) })} />
                            </>
                          )}
                          <TextField label="טקסט הצלחה" value={ir?.successText ?? ''} onChange={(v) => patchInRoom(t, { successText: v })} />
                          <button type="button" className="btn btn-teal" data-testid={`preview-${t}`} onClick={() => setPreview(t)}><Icon name="eye" size={20} /> תצוגה מקדימה של החידה בחדר</button>
                        </div>
                      )}
                    </div>)}
                  </div>
                );
              })}
            </section>

            <section className="card cr-list">
              <div className="cr-sec">
                <h3 className="section-title">פריטים נסתרים בבית (לא חובה)</h3>
                <span className="cr-sec-sum">{world.pickups.length === 0 ? 'אין כרגע' : world.pickups.length === 1 ? 'פריט אחד' : `${world.pickups.length} פריטים`}</span>
              </div>
              <p className="muted">חפץ שאפשר לחפש בו ולמצוא פריט — למשל פתק עם קוד על המקרר. עד 3 פריטים.</p>
              {world.pickups.map((pk, i) => {
                const open = openExtra === pk.id;
                const it = world.items[pk.itemId];
                const setPk = (next: Partial<WorldPickup>) => { const list = [...world.pickups]; list[i] = { ...pk, ...next }; patchWorld({ pickups: list }); };
                return (
                  <div key={pk.id} className={`acc${open ? ' open' : ''}`} data-piece={pk.id}>
                    {accHead({
                      open, onClick: () => togglePiece('pickup', pk.id),
                      lead: <span className="cr-lead"><span className="cr-lead-emoji" aria-hidden="true">{it?.emoji ?? '🎁'}</span><span className="cr-pin cr-pin-pickup"><Icon name="bag" size={14} /></span></span>,
                      title: it?.label ?? `פריט נסתר ${i + 1}`,
                      sub: <span className="cr-where">{where(pk.room, pk.hotspot)}</span>,
                    })}
                    {open && (<div className="acc-body">
                      <div className="world-row">
                        <SelectField label="חדר" value={pk.room} options={roomOptions} onChange={(v) => { const room = v as RoomId; const free = firstFreeHotspot(room, takenExcept('pickup', pk.id)); setPk({ room, hotspot: free && free.room === room ? free.hotspot : (ROOMS.find((r) => r.id === room)?.hotspots[0]?.id ?? pk.hotspot) }); }} />
                        <SelectField label="חפץ" value={pk.hotspot} options={hotspotOptions(pk.room, 'pickup', pk.id, pk.hotspot)} onChange={(v) => setPk({ hotspot: v })} />
                      </div>
                      {spotChips(pk.room, 'pickup', pk.id, pk.hotspot)}
                      {spotWarning(pk.room, pk.hotspot, 'pickup', pk.id)}
                      <SelectField label="הפריט שמוצאים" value={pk.itemId} options={itemOptions.filter((o) => o.value !== '')} onChange={(v) => setPk({ itemId: v })} />
                      <TextField label="טקסט שמוצג כשמוצאים" value={pk.foundText} onChange={(v) => setPk({ foundText: v })} />
                      <button type="button" className="btn btn-ghost cr-remove" onClick={() => { setOpenExtra(null); patchWorld({ pickups: world.pickups.filter((_, j) => j !== i) }); }}>הסרת הפריט</button>
                    </div>)}
                  </div>
                );
              })}
              {world.pickups.length < 3 && (
                <button type="button" className="btn btn-ghost cr-add" onClick={() => {
                  const free = firstFreeHotspot('kitchen', new Set(uses.map((u) => u.key))) ?? { room: 'kitchen' as RoomId, hotspot: 'fridge' };
                  const np: WorldPickup = { id: `pickup-${Date.now()}`, room: free.room, hotspot: free.hotspot, itemId: 'code-note', foundText: '' };
                  patchWorld({ pickups: [...world.pickups, np] });
                  setOpenStage(null); setOpenExtra(np.id); setMapRoom(null);
                }}>+ הוספת פריט נסתר</button>
              )}
            </section>

            <section className="card cr-list">
              <div className="cr-sec">
                <h3 className="section-title">היעד הסופי</h3>
                <span className="cr-sec-sum">סוף המשחק</span>
              </div>
              <div className={`acc${openExtra === 'final' ? ' open' : ''}`} data-piece="final">
                {accHead({
                  open: openExtra === 'final', testId: 'place-final', onClick: () => togglePiece('final', 'final'),
                  lead: <span className="cr-lead"><span className="cr-lead-emoji" aria-hidden="true">{hotspotDef(world.finalTarget.room, world.finalTarget.hotspot).emoji}</span><span className="cr-pin cr-pin-final"><Icon name="lock" size={14} /></span></span>,
                  title: world.finalTarget.label || 'היעד הסופי',
                  sub: <><span className="cr-where">{where(world.finalTarget.room, world.finalTarget.hotspot)}</span><span className="cr-tags">
                    {world.finalTarget.requiresItem && world.items[world.finalTarget.requiresItem] ? <span className="cr-tag">נפתח עם {world.items[world.finalTarget.requiresItem].emoji} {world.items[world.finalTarget.requiresItem].label}</span> : null}
                    {world.finalTarget.requiresAllStages ? <span className="cr-tag">אחרי 5 השלבים</span> : null}
                  </span></>,
                })}
                {openExtra === 'final' && (<div className="acc-body">
                  <div className="world-row">
                    <SelectField label="חדר" value={world.finalTarget.room} options={roomOptions} onChange={(v) => { const room = v as RoomId; const free = firstFreeHotspot(room, takenExcept('final', 'final')); patchWorld({ finalTarget: { ...world.finalTarget, room, hotspot: free && free.room === room ? free.hotspot : (ROOMS.find((r) => r.id === room)?.hotspots[0]?.id ?? world.finalTarget.hotspot) } }); }} />
                    <SelectField label="חפץ" value={world.finalTarget.hotspot} options={hotspotOptions(world.finalTarget.room, 'final', 'final', world.finalTarget.hotspot)} onChange={(v) => patchWorld({ finalTarget: { ...world.finalTarget, hotspot: v } })} />
                  </div>
                  {spotChips(world.finalTarget.room, 'final', 'final', world.finalTarget.hotspot)}
                  {spotWarning(world.finalTarget.room, world.finalTarget.hotspot, 'final', 'final')}
                  <SelectField label="פריט נדרש לפתיחה" value={world.finalTarget.requiresItem ?? ''} options={itemOptions} onChange={(v) => patchWorld({ finalTarget: { ...world.finalTarget, requiresItem: v || undefined } })} />
                  <TextField label="שם היעד" value={world.finalTarget.label} onChange={(v) => patchWorld({ finalTarget: { ...world.finalTarget, label: v } })} />
                  <label className="toggle-row">
                    <span>נפתח רק אחרי שכל 5 השלבים הושלמו</span>
                    <span className="switch"><input type="checkbox" checked={world.finalTarget.requiresAllStages} onChange={(e) => patchWorld({ finalTarget: { ...world.finalTarget, requiresAllStages: e.target.checked } })} /><span /></span>
                  </label>
                </div>)}
              </div>
              <div className="cr-goal" data-field="goal">
                <TextAreaField label="מטרת המשחק (מה השחקנים צריכים להשיג?)" value={world.goal} onChange={(v) => patchWorld({ goal: v })} placeholder="למשל: המתנה נעולה בכספת — מצאו את המפתח ואת הקוד!" />
                <p className="muted">זה הטקסט שפותח את המשחק. {NAME_VAR} יוחלף בשם החוגגת.</p>
              </div>
            </section>
            </div>
          </>
        )}

        {step === 3 && (() => {
          const rows = selected.map((t) => {
            const { errors: errs, warnings: warns } = stageStatus(readiness, t);
            return { t, errs, warns };
          });
          const nBad = rows.filter((r) => r.errs.length).length;
          const nWarn = rows.filter((r) => !r.errs.length && r.warns.length).length;
          return (
            <>
              <div className={`cr-assure${nBad ? ' bad' : ''}`} role="note">
                <span className="cr-assure-icon" aria-hidden="true">{nBad ? '!' : <Icon name="check" size={22} />}</span>
                <div>
                  <strong>{nBad ? (nBad === 1 ? 'שלב אחד דורש תיקון קטן' : `${nBad} שלבים דורשים תיקון קטן`) : 'אפשר לשחק כבר עכשיו'}</strong>
                  <p>{nBad ? 'השלבים המסומנים באדום חוסמים משחק ושיתוף. כל השאר מלאים ופתירים.' : 'התוכן לדוגמה כבר מלא ופתיר — אפשר לדלג. לעריכה: פתחו חידה אחת בכל פעם והחליפו רק מה שתרצו.'}</p>
                  {nWarn ? <p className="cr-assure-more">{nWarn === 1 ? 'בשלב אחד' : `ב־${nWarn} שלבים`} נשאר תוכן לדוגמה שכדאי להחליף.</p> : null}
                </div>
              </div>
              {rows.map(({ t, errs, warns }, i) => {
                const m = STAGE_META[t];
                const content = draft.contents[t] as StageContent & { instructions: string; hints: string[]; answerText: string };
                const Editor = m.Editor;
                const inroom = placementOf(t).mode === 'inroom';
                const open = openStage === t;
                const issues = [...errs, ...warns];
                const state = errs.length ? 'bad' : warns.length ? 'warn' : 'ok'; // same verdict as the finish screen (stageStatus)
                const common = (
                  <>
                    <TextAreaField label={`הוראות לשחקנים (${NAME_VAR} יוחלף בשם החוגגת)`} value={content.instructions} onChange={(v) => patchContent(t, { ...content, instructions: v })} />
                    <StringListField label="רמזים (עד 2)" values={content.hints} onChange={(v) => patchContent(t, { ...content, hints: v.slice(0, 2) })} placeholder="כתבו רמז…" />
                    <TextField label="תשובה / עובדה שמוצגת בסוף השלב" value={content.answerText} onChange={(v) => patchContent(t, { ...content, answerText: v })} />
                  </>
                );
                return (
                  <div className={`card acc cr-content ${state}${open ? ' open' : ''}`} key={t} data-stage={t}>
                    {accHead({
                      open, testId: `content-${t}`, onClick: () => setOpenStage(open ? null : t),
                      lead: <span className="cr-lead"><StageArt type={t} /><span className="cr-pin cr-pin-stage">{i + 1}</span></span>,
                      title: m.title,
                      sub: <>
                        <span className="cr-tags">
                          <span className={`cr-status ${state}`}>{state === 'bad' ? 'דורש תיקון' : state === 'warn' ? 'תוכן דוגמה' : 'מוכן'}</span>
                          <span className="cr-tag">{inroom ? 'חידה בחדר' : 'מיני־משחק'}</span>
                        </span>
                        {state !== 'ok' && !open ? <span className="cr-reason">{state === 'bad' ? errs[0].message : 'נשאר תוכן לדוגמה'}{issues.length > 1 ? ` (ועוד ${issues.length - 1})` : ''}</span> : null}
                      </>,
                    })}
                    {open && (
                      <div className="acc-body">
                        {issues.length ? <ul className="acc-issues">{issues.map((is) => <li key={is.path}>{is.message}</li>)}</ul> : null}
                        {inroom ? (
                          <>
                            <div className="cr-info" data-testid={`inroom-note-${t}`}>השלב הזה מוגדר כ<strong>חידה בחדר</strong> — השחקנים יראו את החידה שהוגדרה במסך "מיקום בבית", לא את המיני־משחק. <button type="button" className="link-btn" onClick={() => { setOpenStage(t); setOpenExtra(null); setMapRoom(null); setStep(2, `[data-stage="${t}"]`); }}>לעריכת החידה בחדר ←</button></div>
                            {common}
                            <button type="button" className="btn btn-teal" data-testid={`preview-${t}`} onClick={() => setPreview(t)}><Icon name="eye" size={20} /> תצוגה מקדימה (החידה בחדר)</button>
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
                            <button type="button" className="btn btn-teal" data-testid={`preview-${t}`} onClick={() => setPreview(t)}><Icon name="eye" size={20} /> תצוגה מקדימה</button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </>
          );
        })()}

        {step === 4 && (
          <>
            <div className="cr-col">
            <section className={`cr-finish ${blocked ? 'blocked' : 'ready'}`}>
              <div className="cr-flag" aria-hidden="true" />
              <div className="cr-finish-in">
                <div className="cr-medal" aria-hidden="true">
                  {blocked
                    ? <svg viewBox="0 0 24 24" focusable="false"><path d="M12 6.5v7M12 17.2v.3" /></svg>
                    : <svg viewBox="0 0 24 24" focusable="false"><path d="M5.5 12.5l4.3 4.3 8.7-9.3" /></svg>}
                </div>
                <h2 className="cr-finish-title">{blocked ? 'כמעט בקו הסיום' : displayName ? `המשחק של ${displayName} מוכן!` : 'המשחק מוכן!'}</h2>
                <p className="cr-finish-sub">{blocked ? 'נשאר לתקן את מה שמסומן כאן למטה — כל שורה מקפיצה ישר למקום הנכון.' : 'שחקו עכשיו כדי לבדוק, או שלחו את הקישור לשחקנים.'}</p>
                <div className="cr-recap" aria-label="המסלול">
                  {selected.map((t, i) => (<span className="cr-recap-item" key={t} title={STAGE_META[t].title}><StageArt type={t} /><span className="cr-pin cr-pin-stage">{i + 1}</span></span>))}
                  <span className="cr-recap-item cr-recap-final" title={world.finalTarget.label}><span className="cr-recap-lock" aria-hidden="true"><Icon name="lock" size={20} /></span></span>
                </div>
                <p className="cr-finish-meta">{selected.length} שלבים · {roomsUsed} חדרים · {draft.showAnswers ? 'עם הצגת תשובות' : 'בלי הצגת תשובות'}</p>
                {readinessBox('לפני משחק או שיתוף צריך לתקן (הטיוטה עצמה נשמרת בכל מקרה):')}
                <button type="button" className="btn btn-coral btn-big" data-testid="creator-play" disabled={blocked} onClick={() => { const c = ready(); if (c) onPlay(c); }}><Icon name="play" size={22} /> שחק עכשיו</button>
              </div>
            </section>

            <section className="card cr-share">
              <h3 className="section-title">שולחים לשחקנים</h3>
              {isFile ? (
                <div className="warn-box" role="alert" data-testid="file-warning">
                  <strong>המשחק נפתח מקובץ במחשב (file://)</strong>
                  <p>קישור שיועתק מכאן מצביע על הדיסק שלכם ולא יעבוד אצל אחרים. כדי לשלוח קישור צריך להעלות את האתר לאחסון (למשל Netlify או GitHub Pages) ולפתוח אותו משם. עד אז: שלחו את <strong>קובץ ה־JSON</strong>.</p>
                  <button type="button" className="btn btn-teal btn-big" data-testid="creator-export-primary" disabled={blocked} onClick={downloadJSON}>ייצוא JSON (מומלץ)</button>
                </div>
              ) : <p className="muted">קישור אחד, בלי התקנה ובלי הרשמה: מי שפותח אותו בטלפון מתחיל לשחק.</p>}
              <button type="button" className={`btn btn-teal${isFile ? '' : ' btn-big'}`} data-testid="creator-share" disabled={blocked || busy} onClick={() => { void copyLink(); }}>{copied ? <><Icon name="check" size={20} /> הועתק!</> : busy ? 'מכינים קישור…' : <><Icon name="share" size={20} /> העתקת קישור לשיתוף</>}</button>
              {hasRecording(draft) ? <p className="share-note" data-testid="audio-note">שימו לב: במשחק יש הקלטה קולית. היא נשמרת במכשיר הזה ובייצוא JSON, אבל <strong>לא עוברת בקישור השיתוף</strong>.</p> : null}
              {shareNote ? <p className="share-note" data-testid="share-note" role="status" style={{ whiteSpace: 'pre-line' }}>{shareNote}</p> : null}
              <p className="share-note cr-privacy" data-testid="privacy-note">חשוב לדעת: קישור השיתוף מכיל את <strong>כל תוכן המשחק, כולל התשובות</strong>. הוא מקודד כדי להתקצר, לא מוצפן — כל מי שמחזיק בקישור יכול לקרוא אותו. אל תכניסו למשחק מידע שלא הייתם שולחים בהודעה רגילה.</p>
            </section>

            </div>
            <div className="cr-col">
            <section className="card" data-testid="creator-prizes">
              <h3 className="section-title">פרסים ותחרות</h3>
              <p className="muted">בסוף המשחק נפתחת תיבת פרס לפי מספר הכוכבים. כתבו מה מחכה בכל תיבה, או השאירו ריק ונעניק תואר כבוד.</p>
              {([['bronze', 'תיבת הארד (לכל מי שמסיים)', ['מדבקת EscapeMe', 'סלפי עם {שם}']], ['silver', `תיבת הכסף (${TIER_META.silver.from} כוכבים ומעלה)`, ['ממתק מהבר', 'לבחור שיר לדי־ג׳יי']], ['gold', `תיבת הזהב (${TIER_META.gold.from} כוכבים ומעלה)`, ['ריקוד עם {שם} על הרחבה', 'מנה ראשונה בקינוחים']]] as const).map(([k, label, ideas]) => (
                <div className="sh-tier" key={k}><Chest tier={k} open={false} />
                  <div className="field"><label htmlFor={`prize-${k}`}>{label}</label>
                    <input id={`prize-${k}`} data-testid={`prize-${k}`} maxLength={PRIZE_MAX} value={draft.show?.[k] ?? ''} placeholder={DEFAULT_PRIZES[k]} onChange={(e) => setPrize(k, e.target.value)} />
                    {draft.show?.[k] ? null : <div className="sh-chips" style={{ margin: '8px 0 0' }}>{ideas.map((t) => <button key={t} type="button" onClick={() => setPrize(k, t)}>+ {t}</button>)}</div>}
                  </div></div>
              ))}
              <div className="field"><label htmlFor="prize-champion">פרס האלופים (מקום ראשון בטבלה)</label>
                <input id="prize-champion" data-testid="prize-champion" maxLength={PRIZE_MAX} value={draft.show?.champion ?? ''} placeholder={DEFAULT_PRIZES.champion} onChange={(e) => setPrize('champion', e.target.value)} /></div>
              <p className="muted">{NAME_VAR} יוחלף בשם החוגגת. כל עריכה של המשחק פותחת טבלת אלופים חדשה, אז כדאי לסיים לערוך לפני ששולחים קישור.</p>
            </section>

            <section className="card cr-backup">
              <h3 className="section-title">שמירה וגיבוי</h3>
              <p className="muted">הטיוטה נשמרת לבד במכשיר הזה. קובץ JSON הוא גיבוי מלא (כולל הקלטה) שאפשר להעביר למכשיר אחר.</p>
              <div className="cr-backup-row">
                <button type="button" className="btn btn-teal" data-testid="creator-save" disabled={blocked} onClick={() => { const c = ready(); if (!c) return; const r = saveDraft(draft, step); if (r.ok) { onSave(c); setSavedAt(true); setStorageError(null); showToast('נשמר ✓'); } else { setSavedAt(false); setStorageError(SAVE_ERROR_TEXT[r.reason]); showToast('השמירה נכשלה — ראו ההודעה למעלה'); } }}>שמירה</button>
                <button type="button" className="btn btn-teal" data-testid="creator-export" disabled={blocked} onClick={downloadJSON}>ייצוא JSON</button>
              </div>
              <button type="button" className="btn btn-ghost cr-import-toggle" aria-expanded={importOpen} onClick={() => setImportOpen(!importOpen)}>ייבוא JSON <Chevron /></button>
              {importOpen && (
                <div className="cr-import">
                  <label className="btn btn-ghost" style={{ cursor: 'pointer' }}>
                    בחירת קובץ JSON
                    <input type="file" accept="application/json,.json" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files?.[0]; if (f) void f.text().then(applyImport); }} />
                  </label>
                  <div className="field" style={{ marginBottom: 0 }}>
                    <textarea aria-label="הדבקת JSON לייבוא" value={importText} placeholder="או הדביקו כאן JSON…" onChange={(e) => setImportText(e.target.value)} />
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
            </section>
            <button type="button" className="cr-reset" onClick={() => { if (window.confirm('לאפס לתבנית הדוגמה? הטיוטה הנוכחית תוחלף.')) { setDraft(clone(DEMO_CONFIG)); showToast('אופס לדוגמה'); } }}><Icon name="undo" size={18} /> איפוס לדוגמה</button>
            </div>
          </>
        )}
      </div>

      <nav className="cr-dock" aria-label="ניווט בין שלבי הבנייה" data-testid="creator-dock">
        {toast ? <div className="toast pop-in" role="status">{toast}</div> : null}
        {step === 1 ? (
          <div className={`cr-tray${canProceedStages ? ' full' : ''}`} role="status" data-testid="pick-counter">
            <span className="cr-tray-slots" aria-hidden="true">
              {[0, 1, 2, 3, 4].map((i) => (selected[i] ? <StageArt key={i} type={selected[i]} className="cr-slot" /> : <span key={i} className="cr-slot empty">{i + 1}</span>))}
            </span>
            <span className="cr-tray-text"><strong>נבחרו {selected.length} מתוך 5</strong>{canProceedStages ? ' ✓' : missing > 0 ? ` · עוד ${missing}` : ''}</span>
          </div>
        ) : null}
        <div className="cr-dock-row">
          <button type="button" className="btn btn-ghost cr-back" aria-label={step === 0 ? 'חזרה הביתה' : '← הקודם'} onClick={() => (step === 0 ? onBack() : setStep(step - 1))}>
            {step === 0 ? <><Icon name="home" size={20} /> חזרה הביתה</> : <><Arrow dir="back" /> הקודם</>}
          </button>
          {step < 4 ? (
            <button type="button" className="btn btn-coral cr-next" aria-label={step === 3 ? 'דלגו / המשיכו לסיום →' : 'הבא →'} disabled={step === 1 && !canProceedStages} onClick={() => {
              if (step === 0 && nameError) { setNameTried(true); showToast('צריך שם כדי להמשיך'); rootRef.current?.querySelector<HTMLElement>('[data-testid="name-input"]')?.focus(); return; }
              setStep(step + 1);
            }}>
              {step === 3 ? 'המשיכו לסיום' : <>הבא<small> · {STEP_SHORT[step + 1]}</small></>} <Arrow dir="fwd" />
            </button>
          ) : (
            <button type="button" className="btn btn-ghost cr-home" onClick={onBack}><Icon name="home" size={20} /> לדף הבית</button>
          )}
        </div>
      </nav>

      {preview && (() => {
        const PreviewPlayer = STAGE_META[preview].Player;
        const pp = placementOf(preview);
        const previewApi = { addPoints: () => undefined, finish: () => { setPreview(null); showToast('התצוגה הסתיימה'); }, feedback: (kind: 'good' | 'bad') => feedbackBuzz(kind) };
        return (
          <div className="modal-overlay" role="dialog" aria-modal="true" aria-label={`תצוגה מקדימה: ${STAGE_META[preview].title}`} data-testid="preview-modal" onKeyDown={(e) => { if (e.key === 'Escape') setPreview(null); }}>
            <div className="modal-frame pop-in">
              <div className="modal-frame-body">
                <div className="cr-modal-head">
                  <strong>תצוגה מקדימה · {STAGE_META[preview].title}</strong>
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
    </div>
  );
}
