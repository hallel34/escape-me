import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import type { GameConfig, StageApi, StageContent, StageResult, StageType } from '../types';
import { PAR_SECONDS } from '../types';
import { STAGE_META } from '../stages/registry';
import { Clapper, ScreenTitle, Signed, signed } from './ui';
import HouseList2D from './HouseList2D';
import InRoomPuzzle from './InRoomPuzzle';
import { SAVE_ERROR_TEXT, clearSession, defaultWorld, gameId, leagueId, loadSession, saveSession } from '../store';
import type { SessionState, StageCarry } from '../store';
import { deepFill, displayName } from '../validation';
import { hotspotDef, roomLabel } from '../world/catalog';
import { buzz, exitFullscreen, feedbackBuzz, needsOrientationPermission, probeCamera, releaseWakeLock, requestOrientationPermission, requestWakeLock, tryFullscreen } from '../lib/device';
import { isWebGLAvailable } from '../lib/webgl';
import { tapProps } from '../lib/tap';
import { resetHousePose } from '../three/housePose';
import '../world/world-ui.css';
import type { LeagueEntry, Power, ShowState } from '../show/engine';
import { BOOST_POINTS, COINS, HINT_COINS, STREAK_EVERY, STREAK_POINTS, addToLeague, applyPower, cleanName, loadLeague, makeEntry, newShow, purse, readShow, removeFromLeague, starsFor, tally, tierFor } from '../show/engine';
import { BoxPick, Duel, Finale, LeagueScreen, MuteButton, PlayerCard, PopLayer, RivalBanner, RulesCard, StageStars, StatusStrip, TitleCard, starsReason } from '../show/parts';
import type { Pop } from '../show/parts';
import { Chest, Coin } from '../show/art';
import { sfx } from '../lib/sfx';

const House3D = lazy(() => import('../three/House3D'));

type Phase = 'league' | 'box' | 'intro' | 'permissions' | 'house' | 'playing' | 'inroom' | 'stage-done' | 'final';
type PermStatus = 'unknown' | 'ok' | 'warn';

/* Scoring, per stage (see api.finish): score = max(0, 200 + speed bonus (0..100) + points earned in the stage - 50 * hints).
   Points earned / lost inside a stage, by type:
   - code lock (in-room): +40 solve, -15 per wrong full code        - riddle (in-room): +40 solve, -10 per wrong option
   - search (in-room): +40                                           - family-tree: +10 per placement, -15 per wrong placement
   - flashlight-objects: +30 per find, -20 per decoy, -10 per object tapped in the dark (once each)
   - photo-puzzle: +40 colour mission (other stages have their own +/- values, see the stage files).
   The stage score is floored at 0. v12: the league total adds coins, streaks, boosts and medals on top (show/engine.ts tally). */
const KIND_TITLE = {
  code: { emoji: '🔢', title: 'מנעול קוד' },
  riddle: { emoji: '❓', title: 'חידה בחדר' },
  search: { emoji: '🔍', title: 'חיפוש יסודי' },
} as const;

function fmt(sec: number): string {
  const m = Math.floor(sec / 60); const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function Player({ config, onBack, openLeague = false, challengerId = null }: { config: GameConfig; onBack: () => void; openLeague?: boolean; challengerId?: string | null }) {
  /* v10: progress is a per-game SESSION in localStorage (QA-05). Refresh, closing the tab or
     going back to the menu never erases it; only an explicit "התחל מחדש" does. */
  const gid = useMemo(() => gameId(config), [config]);
  const lid = useMemo(() => leagueId(config), [config]);
  const saved = useMemo<SessionState | null>(() => loadSession(gid), [gid]);
  /** the stored run was wiped (restart / next player): there is nothing left to continue */
  const [wiped, setWiped] = useState(false);
  const resumable = !wiped && !!saved && !saved.finished && saved.results.length + saved.inventory.length + Object.keys(saved.carry).length + (saved.show?.coins?.length ?? 0) > 0;
  /** a finished run whose prize screen can be opened again (refresh, or back from the share sheet) */
  const claim = useMemo(() => (saved?.finished ? readShow(saved.show) : null), [saved]);
  const [phase, setPhase] = useState<Phase>(openLeague ? 'league' : 'intro');
  const [stageIdx, setStageIdx] = useState(0);
  const [results, setResults] = useState<StageResult[]>(() => (saved && !saved.finished ? saved.results.filter((r) => config.stageOrder.includes(r.type)) : []));
  const [prefer2D, setPrefer2D] = useState<boolean>(() => !!saved?.prefer2D);
  const [finished, setFinished] = useState(false);
  const carryRef = useRef<Partial<Record<StageType, StageCarry>>>(saved && !saved.finished ? { ...saved.carry } : {});
  const playSecondsRef = useRef<number>(saved && !saved.finished ? saved.playSeconds : 0);
  const [playTick, setPlayTick] = useState(0);
  const saveWarned = useRef(false);
  /** true while the browser refuses to store the session — the UI must not promise "saved" then */
  const [saveFailed, setSaveFailed] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [shownHint, setShownHint] = useState<string | null>(null);
  const [stagePoints, setStagePoints] = useState(0);
  /** sum of the mistakes (negative points) of the open stage, shown as its own chip */
  const [penaltyShown, setPenaltyShown] = useState(0);
  const [runId, setRunId] = useState(0);
  const [lastResult, setLastResult] = useState<StageResult | null>(null);
  const [lastExtra, setLastExtra] = useState({ boost: 0, streak: 0 });
  const [lastGranted, setLastGranted] = useState<string | null>(null);
  const [camStatus, setCamStatus] = useState<PermStatus>('unknown');
  const [compassStatus, setCompassStatus] = useState<PermStatus>('unknown');
  // v5 world state
  const [inventory, setInventory] = useState<string[]>(() => (saved && !saved.finished ? saved.inventory : []));
  const [takenPickups, setTakenPickups] = useState<string[]>(() => (saved && !saved.finished ? saved.takenPickups : []));
  const [notice, setNotice] = useState<string | null>(null);
  /* v9.1: every item keeps its note (e.g. the code on the fridge note) and can be re-read from the bag */
  const [itemNotes, setItemNotes] = useState<Record<string, string>>(() => (saved && !saved.finished ? saved.itemNotes : {}));
  const [inspect, setInspect] = useState<string | null>(null);
  const closeNoteTap = useMemo(() => tapProps(() => setInspect(null)), []);

  /* v12 show state: the ref is the truth (written inside game events), the state mirrors it for rendering */
  const [show, setShowState] = useState<ShowState>(() => (saved && !saved.finished ? readShow(saved.show) : newShow({ name: '', avatar: 0 })));
  const showRef = useRef(show);
  const patchShow = useCallback((next: Partial<ShowState>) => { showRef.current = { ...showRef.current, ...next }; setShowState(showRef.current); }, []);
  const [league, setLeague] = useState<LeagueEntry[]>(() => loadLeague(lid));
  /** the result to beat, fixed when a run starts so our own result never becomes our rival */
  const pickRival = useCallback((l: LeagueEntry[]) => l.find((e) => e.id === challengerId) ?? l[0] ?? null, [challengerId]);
  const [rival, setRival] = useState<LeagueEntry | null>(() => pickRival(league));
  const [myEntry, setMyEntry] = useState<LeagueEntry | null>(null);
  const [boxFor, setBoxFor] = useState<StageType | null>(null);
  const [liveStreak, setLiveStreak] = useState(0);
  const [pop, setPop] = useState<Pop | null>(null);
  const popTimer = useRef(0);
  const flash = useCallback((kind: Pop['kind'], text: string) => {
    setPop({ id: Date.now() + Math.random(), kind, text });
    window.clearTimeout(popTimer.current); popTimer.current = window.setTimeout(() => setPop(null), 1500);
  }, []);
  useEffect(() => () => window.clearTimeout(popTimer.current), []);
  const mistakesRef = useRef(0);
  const freeHintsRef = useRef(0);
  /** streak while a stage is open; good answers are banked only when the stage is finished, so replaying one cannot farm it */
  const streakRef = useRef(0);
  const streakPendingRef = useRef(0);
  const streakPeakRef = useRef(0);
  /** everything a stage reports in one tap is ONE mistake: absorbed as a whole or counted as a whole */
  const burstRef = useRef<'none' | 'absorbed' | 'counted'>('none');
  /** set once when the final target opens: the same run is always the same league entry */
  const finalAtRef = useRef(0);

  const pointsRef = useRef(0);
  const elapsedRef = useRef(0);
  const hintsRef = useRef(0);
  const wakeLockRef = useRef<unknown>(null);
  const finishedRef = useRef(false);
  const stageIdxRef = useRef(0);
  const noticeTimer = useRef<number>(0);
  /* V10-01: the session is written SYNCHRONOUSLY from refs (hint, mistake, entering / leaving a stage,
     pagehide, tab hidden, every 5 s) — a write that waits for the next React render is lost on refresh. */
  /** the stage that is open right now (null in the house / menus) */
  const activeStageRef = useRef<StageType | null>(null);
  /** sum of the NEGATIVE points of the open stage — the only points a carry keeps (a bonus is never banked) */
  const penaltyRef = useRef(0);
  const startedRef = useRef(false);
  const resultsRef = useRef(results);
  const inventoryRef = useRef(inventory);
  const takenPickupsRef = useRef(takenPickups);
  const itemNotesRef = useRef(itemNotes);
  const prefer2DRef = useRef(prefer2D);
  const gameFinishedRef = useRef(finished);

  const webglOk = useMemo(() => isWebGLAvailable(), []);
  const world = useMemo(
    () => deepFill(config.world ?? defaultWorld(config.celebrantName, config.stageOrder), config.celebrantName),
    [config],
  );

  /** every user-visible celebrant name goes through this: the demo's "(דוגמה)" marker never shows during play */
  const celeb = displayName(config.celebrantName);
  /** what a stage is called while playing: an in-room puzzle is named after its kind, not after the stage type */
  const stageLabel = useCallback((t: StageType): { emoji: string; title: string } => {
    const pl = world.placements[t];
    if (pl?.mode === 'inroom' && pl.inRoom) return KIND_TITLE[pl.inRoom.kind] ?? { emoji: STAGE_META[t].emoji, title: STAGE_META[t].title };
    return { emoji: STAGE_META[t].emoji, title: STAGE_META[t].title };
  }, [world]);

  const type = config.stageOrder[stageIdx];
  const meta = STAGE_META[type];
  // `{שם}` in template text becomes the celebrant's name; free text is left exactly as written
  const content = useMemo(() => deepFill(config.contents[type], config.celebrantName) as StageContent, [config, type]);
  const totalScore = useMemo(() => results.reduce((a, r) => a + r.score, 0), [results]);
  const totalTime = useMemo(() => results.reduce((a, r) => a + r.seconds, 0), [results]);
  const doneTypes = useMemo(() => new Set<StageType>(results.map((r) => r.type)), [results]);
  const allStagesDone = config.stageOrder.every((t) => doneTypes.has(t));

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(null), 4200);
  }, []);

  const finalLockedReason = useMemo(() => {
    const ft = world.finalTarget;
    const missing: string[] = [];
    if (ft.requiresAllStages && !allStagesDone) {
      const left = config.stageOrder.length - doneTypes.size;
      missing.push(left === 1 ? 'עוד שלב אחד בבית' : `עוד ${left} שלבים בבית`);
    }
    if (ft.requiresItem && !inventory.includes(ft.requiresItem)) {
      const item = world.items[ft.requiresItem];
      missing.push(`הפריט: ${item ? `${item.emoji} ${item.label}` : ft.requiresItem}`);
    }
    if (missing.length === 0) return null;
    return `🔒 ${ft.label} נעול — חסר: ${missing.join(' · ')}`;
  }, [world, allStagesDone, doneTypes, inventory, config.stageOrder.length]);

  /** Write the session to storage NOW, from refs only (safe inside pagehide / timers / event handlers). */
  const flushSession = useCallback(() => {
    if (!startedRef.current) return; // before "start / continue" the stored session stays untouched
    const r = saveSession({
      v: 1, gameId: gid, results: resultsRef.current, inventory: inventoryRef.current, takenPickups: takenPickupsRef.current,
      itemNotes: itemNotesRef.current, carry: carryRef.current, playSeconds: playSecondsRef.current,
      finished: gameFinishedRef.current, prefer2D: prefer2DRef.current, show: showRef.current, updatedAt: Date.now(),
    });
    setSaveFailed(!r.ok);
    if (!r.ok && !saveWarned.current) { saveWarned.current = true; setNotice(`💾 ${SAVE_ERROR_TEXT[r.reason]}`); }
  }, [gid]);

  /* penalties, hints and time of an UNFINISHED stage survive leaving it (QA-08) and a refresh (V10-01) */
  const snapshotStage = useCallback(() => {
    const t = activeStageRef.current;
    if (!t || finishedRef.current) return;
    const prev = carryRef.current[t];
    carryRef.current = {
      ...carryRef.current,
      [t]: { points: Math.min(0, penaltyRef.current), hintsUsed: hintsRef.current, seconds: elapsedRef.current, attempts: prev?.attempts ?? 1, mistakes: mistakesRef.current, freeHints: freeHintsRef.current },
    };
  }, []);

  /** snapshot the open stage (if any) and store the session, synchronously */
  const persistNow = useCallback(() => { snapshotStage(); flushSession(); }, [snapshotStage, flushSession]);

  useEffect(() => {
    if (phase !== 'playing' && phase !== 'inroom') return;
    // puzzle time does not run while the tab is in the background
    const id = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      elapsedRef.current += 1;
      setElapsed(elapsedRef.current);
      if (elapsedRef.current % 5 === 0) persistNow(); // elapsed time survives a refresh too
    }, 1000);
    return () => window.clearInterval(id);
  }, [phase, stageIdx, runId, persistNow]);

  /* total play time (wandering + puzzles), only while the game is on screen */
  useEffect(() => {
    if (phase === 'league' || phase === 'intro' || phase === 'permissions' || phase === 'final') return;
    const id = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      playSecondsRef.current += 1;
      if (playSecondsRef.current % 5 === 0) setPlayTick((t) => t + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [phase]);

  /* refresh / closing the tab / switching apps: flush directly — no React render will follow */
  useEffect(() => {
    const onVisibility = () => { if (document.visibilityState === 'hidden') persistNow(); };
    const onPageHide = () => { persistNow(); };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    return () => { document.removeEventListener('visibilitychange', onVisibility); window.removeEventListener('pagehide', onPageHide); };
  }, [persistNow]);

  /* persist the session on every meaningful state change (the refs mirror the committed state) */
  const started = phase !== 'league' && phase !== 'intro' && phase !== 'permissions';
  useEffect(() => {
    resultsRef.current = results; inventoryRef.current = inventory; takenPickupsRef.current = takenPickups;
    itemNotesRef.current = itemNotes; prefer2DRef.current = prefer2D; gameFinishedRef.current = finished;
    startedRef.current = started;
    if (!started) return; // nothing new yet: keep the stored session untouched until the player continues or restarts
    persistNow();
  }, [started, results, inventory, takenPickups, itemNotes, playTick, finished, prefer2D, show, persistNow]);

  const releaseSession = useCallback(() => {
    releaseWakeLock(wakeLockRef.current); wakeLockRef.current = null;
    exitFullscreen();
  }, []);

  useEffect(() => () => { releaseSession(); }, [releaseSession]);

  useEffect(() => {
    if (phase !== 'final') return;
    setFinished(true);
    releaseSession();
    if (showRef.current.outcome) { setMyEntry(showRef.current.outcome.entry); return; } // back from the league or after a refresh: nothing is recomputed
    const t = tally(resultsRef.current, showRef.current, rival?.total ?? null);
    const entry = makeEntry(lid, {
      name: cleanName(showRef.current.player.name) || 'אורחים', avatar: showRef.current.player.avatar, total: t.total, seconds: t.seconds, stars: t.stars, coins: t.coins, medals: t.medals.length,
      scores: config.stageOrder.map((s) => resultsRef.current.find((r) => r.type === s)?.score ?? 0), at: finalAtRef.current,
    });
    const l = addToLeague(lid, [entry]);
    patchShow({ outcome: { entry, tally: t } });
    setMyEntry(entry); setLeague(l.league);
    if (!l.saved) setNotice('💾 הדפדפן חוסם שמירה, ולכן התוצאה לא תישאר בטבלה אחרי סגירת הדף.');
    const fire = (x: number, delay: number) => window.setTimeout(() => {
      try { void confetti({ disableForReducedMotion: true, particleCount: 90, spread: 75, origin: { x, y: 0.6 } }); } catch { /* ignore */ }
    }, delay);
    fire(0.3, 0); fire(0.7, 250); fire(0.5, 500);
  }, [phase, releaseSession, lid, config.stageOrder, rival, patchShow]);

  const resetStage = useCallback(() => {
    pointsRef.current = 0; penaltyRef.current = 0; hintsRef.current = 0; elapsedRef.current = 0; finishedRef.current = false;
    setStagePoints(0); setPenaltyShown(0); setHintsUsed(0); setElapsed(0); setShownHint(null);
    setLastGranted(null);
    mistakesRef.current = 0; freeHintsRef.current = 0;
    streakRef.current = showRef.current.streak; streakPendingRef.current = 0; streakPeakRef.current = 0;
  }, []);

  const wipeProgress = useCallback(() => {
    clearSession(gid); setWiped(true);
    activeStageRef.current = null;
    carryRef.current = {}; playSecondsRef.current = 0;
    resultsRef.current = []; inventoryRef.current = []; takenPickupsRef.current = []; itemNotesRef.current = {}; gameFinishedRef.current = false;
    setResults([]); setStageIdx(0); setRunId((r) => r + 1); setFinished(false);
    setInventory([]); setTakenPickups([]); setItemNotes({}); setInspect(null); resetHousePose();
    patchShow(newShow(showRef.current.player)); setMyEntry(null);
    const l = loadLeague(lid); setLeague(l); setRival(pickRival(l));
    resetStage();
  }, [gid, lid, resetStage, patchShow, pickRival]);

  /** fresh = "התחל מחדש" (explicit); otherwise continue the stored session */
  const startGame = useCallback(async (fresh: boolean) => {
    tryFullscreen(document.documentElement);
    wakeLockRef.current = await requestWakeLock();
    if (fresh) wipeProgress(); else { setRunId((r) => r + 1); resetStage(); }
    setPhase('house');
  }, [resetStage, wipeProgress]);

  const enterStage = useCallback((i: number) => {
    const t = config.stageOrder[i];
    if (doneTypes.has(t)) return;
    setStageIdx(i);
    stageIdxRef.current = i;
    setRunId((r) => r + 1);
    resetStage();
    // coming back to a stage that was left unfinished: its penalties, used hints and time are still there
    const c = carryRef.current[t];
    if (c) {
      pointsRef.current = c.points; penaltyRef.current = c.points; hintsRef.current = c.hintsUsed; elapsedRef.current = c.seconds;
      setStagePoints(c.points); setPenaltyShown(Math.min(0, c.points)); setHintsUsed(c.hintsUsed); setElapsed(c.seconds);
      mistakesRef.current = c.mistakes ?? 0; freeHintsRef.current = c.freeHints ?? 0;
      carryRef.current = { ...carryRef.current, [t]: { ...c, attempts: c.attempts + 1 } };
    }
    activeStageRef.current = t;
    persistNow(); // the open stage is in the session from its first second
    const placement = world.placements[t];
    setPhase(placement?.mode === 'inroom' ? 'inroom' : 'playing');
  }, [resetStage, config.stageOrder, doneTypes, world, persistNow]);

  const takePickup = useCallback((pickupId: string) => {
    const pk = world.pickups.find((p) => p.id === pickupId);
    if (!pk || takenPickups.includes(pickupId)) return;
    setTakenPickups((prev) => [...prev, pickupId]);
    setInventory((prev) => (prev.includes(pk.itemId) ? prev : [...prev, pk.itemId]));
    setItemNotes((prev) => ({ ...prev, [pk.itemId]: pk.foundText || 'מצאתם את זה בבית.' }));
    setInspect(pk.itemId); // opens the note; it stays readable from the bag afterwards
    buzz(25);
  }, [world, takenPickups]);

  const takeCoin = useCallback((id: string) => {
    const s = showRef.current;
    if (s.coins.includes(id)) return;
    patchShow({ coins: [...s.coins, id] });
    const n = s.coins.length + 1;
    sfx.coin(); buzz(15);
    flash('coin', n === COINS.length ? 'כל המטבעות נמצאו!' : `מטבע! ${n}/${COINS.length}`);
  }, [patchShow, flash]);

  const tryFinal = useCallback(() => {
    if (finalLockedReason) { showNotice(finalLockedReason); buzz(30); return; }
    finalAtRef.current = Date.now();
    setPhase('final');
  }, [finalLockedReason, showNotice]);

  const api: StageApi = useMemo(() => ({
    addPoints: (n: number) => {
      const mark = (b: 'absorbed' | 'counted') => { burstRef.current = b; queueMicrotask(() => { burstRef.current = 'none'; }); };
      if (n < 0 && burstRef.current === 'absorbed') return;
      if (n < 0 && burstRef.current === 'none' && showRef.current.powers.shield > 0) {
        // the shield eats this mistake: no points lost, no star lost, and the streak stands
        patchShow({ powers: { ...showRef.current.powers, shield: showRef.current.powers.shield - 1 } });
        mark('absorbed');
        flash('shield', '🛡️ המגן ספג את הטעות!');
        persistNow();
        return;
      }
      if (n < 0 && burstRef.current === 'none') { mistakesRef.current += 1; mark('counted'); }
      pointsRef.current += n; setStagePoints(pointsRef.current);
      // a penalty is stored at once; a bonus is never banked, so it cannot be earned twice
      if (n < 0) { penaltyRef.current += n; setPenaltyShown(penaltyRef.current); persistNow(); }
    },
    feedback: (kind: 'good' | 'bad') => {
      feedbackBuzz(kind);
      if (kind === 'good') {
        const k = streakRef.current + 1; streakRef.current = k;
        streakPeakRef.current = Math.max(streakPeakRef.current, k);
        if (k % STREAK_EVERY === 0) { streakPendingRef.current += STREAK_POINTS; sfx.streak(); flash('streak', `🔥 רצף ${k}! +${STREAK_POINTS}`); } else sfx.good(k);
        setLiveStreak(k);
        return;
      }
      sfx.bad();
      if (burstRef.current !== 'counted') return; // absorbed by the shield, or only a nudge that cost nothing
      streakRef.current = 0; setLiveStreak(0);
      if (showRef.current.streak) patchShow({ streak: 0 });
    },
    restart: () => {
      if (finishedRef.current) return;
      pointsRef.current = penaltyRef.current; setStagePoints(pointsRef.current);
      streakRef.current = showRef.current.streak; streakPendingRef.current = 0; streakPeakRef.current = 0; setLiveStreak(streakRef.current);
    },
    finish: () => {
      if (finishedRef.current) return;
      finishedRef.current = true;
      const t = config.stageOrder[stageIdxRef.current];
      const par = PAR_SECONDS[t];
      const timeBonus = Math.max(0, Math.round(100 * (1 - elapsedRef.current / (2 * par))));
      const paidHints = Math.max(0, hintsRef.current - freeHintsRef.current);
      const score = Math.max(0, 200 + timeBonus + pointsRef.current - 50 * paidHints);
      const sh = showRef.current; const boosted = sh.powers.boost > 0;
      patchShow({
        stages: { ...sh.stages, [t]: { stars: starsFor(mistakesRef.current, paidHints), mistakes: mistakesRef.current, hints: paidHints } },
        streak: streakRef.current, bestStreak: Math.max(sh.bestStreak, streakPeakRef.current), streakBonus: sh.streakBonus + streakPendingRef.current,
        boostBonus: sh.boostBonus + (boosted ? BOOST_POINTS : 0), powers: { ...sh.powers, boost: sh.powers.boost - (boosted ? 1 : 0) },
      });
      setLastExtra({ boost: boosted ? BOOST_POINTS : 0, streak: streakPendingRef.current });
      const res: StageResult = { type: t, score, seconds: elapsedRef.current, hintsUsed: hintsRef.current };
      setLastResult(res);
      // a stage is recorded once, however many taps / timers fire
      setResults((prev) => (prev.some((r) => r.type === t) ? prev : [...prev, res]));
      if (!resultsRef.current.some((r) => r.type === t)) resultsRef.current = [...resultsRef.current, res];
      const rest = { ...carryRef.current }; delete rest[t]; carryRef.current = rest;
      activeStageRef.current = null;
      const grant = world.placements[t]?.givesItem;
      if (grant) {
        const note = `קיבלתם את הפריט הזה כשסיימתם את השלב "${stageLabel(t).title}".`;
        setInventory((prev) => (prev.includes(grant) ? prev : [...prev, grant]));
        setLastGranted(grant);
        setItemNotes((prev) => ({ ...prev, [grant]: prev[grant] ?? note }));
        if (!inventoryRef.current.includes(grant)) inventoryRef.current = [...inventoryRef.current, grant];
        itemNotesRef.current = { ...itemNotesRef.current, [grant]: itemNotesRef.current[grant] ?? note };
      }
      flushSession(); // the result replaces the carry in one write
      setPhase('stage-done');
    },
  }), [config.stageOrder, world, persistNow, flushSession, stageLabel, patchShow, flash]);

  useEffect(() => { stageIdxRef.current = stageIdx; }, [stageIdx]);

  const useHint = (withCoins = false) => {
    const hints = (content as { hints: string[] }).hints ?? [];
    if (hintsRef.current >= hints.length) return;
    const next = hints[hintsRef.current];
    const sh = showRef.current;
    if (withCoins) {
      if (purse(sh) < HINT_COINS) return;
      patchShow({ coinsSpent: sh.coinsSpent + HINT_COINS }); freeHintsRef.current += 1; sfx.coin();
    } else if (sh.powers.hint > 0) {
      patchShow({ powers: { ...sh.powers, hint: sh.powers.hint - 1 } }); freeHintsRef.current += 1; flash('hint', '💡 רמז במתנה!');
    }
    hintsRef.current += 1; setHintsUsed(hintsRef.current);
    setShownHint(next);
    persistNow(); // a paid hint is stored at once
    buzz(15);
  };

  const reopenPrize = () => {
    if (!saved || !claim?.outcome) return;
    resultsRef.current = saved.results; inventoryRef.current = saved.inventory; takenPickupsRef.current = saved.takenPickups; itemNotesRef.current = saved.itemNotes;
    playSecondsRef.current = saved.playSeconds; gameFinishedRef.current = true;
    setResults(saved.results); setInventory(saved.inventory); setTakenPickups(saved.takenPickups); setItemNotes(saved.itemNotes); setFinished(true);
    patchShow(claim); setPhase('final'); window.scrollTo(0, 0);
  };
  const restart = () => { startedRef.current = false; wipeProgress(); setPhase('intro'); };
  const nextPlayer = () => { patchShow({ player: { name: '', avatar: (showRef.current.player.avatar + 1) % 8 } }); restart(); window.scrollTo(0, 0); };
  /** leave an unfinished stage for the house — the session and the stage's penalties stay */
  const backToHouse = () => { persistNow(); activeStageRef.current = null; setShownHint(null); setLiveStreak(0); setPhase('house'); };
  /** leave the game for the menu — progress is kept and can be continued */
  const exitToMenu = () => { persistNow(); activeStageRef.current = null; onBack(); };

  const noticeEl = notice ? <div className="world-toast pop-in" role="status">{notice}</div> : null;

  const use3D = webglOk && !prefer2D;
  const allHints = (content as { hints?: string[] }).hints ?? [];
  // hints already paid for stay visible (also after leaving the stage and coming back)
  const usedHintsEl = hintsUsed > 0 ? (
    <div className="hint-bubble pop-in" data-testid="used-hints">
      {allHints.slice(0, hintsUsed).map((h, i) => <div key={i}>💡 {h}</div>)}
    </div>
  ) : null;
  void shownHint;

  const inspectItem = inspect ? world.items[inspect] : null;
  const inspectEl = inspect ? (
    <div className="item-note-overlay" role="dialog" aria-modal="true" data-testid="item-note" onClick={() => setInspect(null)}>
      <div className="item-note pop-in" onClick={(e) => e.stopPropagation()}>
        <div className="item-note-emoji">{inspectItem?.emoji ?? '📦'}</div>
        <div className="item-note-title">{inspectItem?.label ?? inspect}</div>
        <p className="item-note-text">{itemNotes[inspect] ?? 'הפריט נמצא בתיק שלכם.'}</p>
        <button type="button" className="btn btn-teal btn-big" data-testid="item-note-close" {...closeNoteTap}>הבנתי — חזרה למשחק</button>
        <p className="muted" style={{ margin: '8px 0 0' }}>אפשר לקרוא שוב בכל רגע: לחצו על הפריט בתיק 🎒</p>
      </div>
    </div>
  ) : null;

  const inventoryBar = (
    <div className="inventory-bar" data-testid="inventory-bar">
      <span className="inv-title">🎒 התיק שלי:</span>
      {inventory.length === 0
        ? <span className="inventory-empty">עדיין ריק — אספו פריטים בבית</span>
        : inventory.map((id) => {
          const item = world.items[id];
          return <button key={id} type="button" className="inventory-chip" data-testid={`inv-${id}`} onClick={() => setInspect(id)}>{item ? `${item.emoji} ${item.label}` : id} 👁</button>;
        })}
    </div>
  );

  const leagueName = displayName(config.celebrantName) || config.celebrantName;
  const canBuyHint = hintsUsed < allHints.length && show.powers.hint === 0 && purse(show) >= HINT_COINS;
  /** coins, streak and powers of the open stage + the two decorations that never block a tap */
  const showBar = (
    <>
      <div className="sh-stagebar"><StatusStrip show={{ ...show, streak: liveStreak }} coins={purse(show)} />
        {canBuyHint ? <button type="button" className="sh-buy" data-testid="buy-hint" onClick={() => useHint(true)}>רמז ב־{HINT_COINS} <Coin size={18} /></button> : null}
        <MuteButton className="sh-round sh-round-s" /></div>
      <PopLayer pop={pop} />
      <TitleCard key={`${type}-${runId}`} n={results.length + 1} of={config.stageOrder.length} {...stageLabel(type)} />
    </>
  );

  /** a stage whose surprise box was not opened yet (refresh or "back to the house" before choosing) */
  const pendingBox = allStagesDone ? undefined : results.find((r) => show.stages[r.type] && show.boxes[r.type] === undefined)?.type;
  const boxPick = (t: StageType) => <BoxPick key={t} show={show} stageIndex={config.stageOrder.indexOf(t)} picked={show.boxes[t]} onPick={(i: number, p: Power) => { const s = showRef.current; if (s.boxes[t] === undefined) patchShow({ ...applyPower(s, p), boxes: { ...s.boxes, [t]: i } }); }} />;
  const boxButton = pendingBox ? <button type="button" className="house3d-inv-chip sh-pill sh-boxchip" data-testid="pending-box" onClick={() => { setBoxFor(pendingBox); setPhase('box'); }}>🎁 קופסה מחכה לכם</button> : null;

  if (phase === 'box' && boxFor) {
    return <div className="sh-screen screen-enter"><Clapper />{boxPick(boxFor)}<button type="button" className="btn btn-teal btn-big" onClick={() => setPhase('house')}>🏠 חזרה לבית</button></div>;
  }

  if (phase === 'league') {
    return (
      <LeagueScreen config={config} gid={lid} celebrant={leagueName} league={league}
        onAdd={(e) => { const l = addToLeague(lid, [e]); setLeague(l.league); setRival(pickRival(l.league)); return l.saved; }}
        onRemove={(e) => { if (window.confirm(`להסיר את ${e.name} מהטבלה?`)) { const l = removeFromLeague(lid, e.id); setLeague(l); setRival(pickRival(l)); } }}
        onBack={() => { if (myEntry) setPhase('final'); else if (openLeague) onBack(); else setPhase('intro'); }}
        onPlay={() => { if (myEntry) nextPlayer(); else setPhase('intro'); }} />
    );
  }

  if (phase === 'intro') {
    return (
      <div className="screen-enter" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <Clapper />
        <ScreenTitle emoji="🎬" title={`המשחק של ${celeb}`} subtitle="תיבת בריחה דיגיטלית · הרפתקה בבית" />
        {claim?.outcome && !wiped ? <button type="button" className="sh-claim" data-testid="reopen-prize" onClick={reopenPrize}><Chest tier={tierFor(claim.outcome.tally.stars)} open={!!claim.chest} /><span>{claim.outcome.entry.name} כבר בסוף!<br />חזרה לתיבת הפרס ולתעודה</span></button> : null}
        <PlayerCard name={show.player.name} avatar={show.player.avatar} onChange={(name, avatar) => patchShow({ player: { name, avatar } })} />
        {rival ? <RivalBanner rival={rival} challenge={rival.id === challengerId} /> : null}
        <div className="card" style={{ border: '2.5px solid var(--gold)' }}>
          <h2 className="section-title">🎯 המטרה</h2>
          <p style={{ fontWeight: 700, lineHeight: 1.55, margin: 0 }}>{world.goal}</p>
          <div style={{ height: 14 }} />
          {resumable ? (
            <>
              <div className="note" data-testid="resume-note" style={{ textAlign: 'center' }}>💾 יש לכם משחק שמור: הושלמו <strong>{results.length} מתוך {config.stageOrder.length}</strong> שלבים{inventory.length ? ` · ${inventory.length} פריטים בתיק` : ''}.</div>
              <div style={{ height: 8 }} />
              <button type="button" className="btn btn-coral btn-big" data-testid="resume-game" onClick={() => { void startGame(false); }}>▶ המשך משחק</button>
              <div style={{ height: 8 }} />
              <button type="button" className="btn btn-ghost" data-testid="restart-game" style={{ color: 'var(--wood-dark)', boxShadow: 'inset 0 0 0 2px var(--wood)', width: '100%' }} onClick={() => { if (window.confirm('להתחיל מחדש? ההתקדמות, הניקוד והפריטים שנאספו יימחקו.')) { wipeProgress(); setPhase('permissions'); } }}>🔁 התחל מחדש</button>
            </>
          ) : (
            <button type="button" className="btn btn-coral btn-big" onClick={() => setPhase('permissions')}>קדימה, בואו נתחיל ▶</button>
          )}
        </div>
        <div className="card">
          <h2 className="section-title">איך משחקים?</h2>
          <p>🏠 <strong>מסתובבים בבית</strong> — חדר חדר, כמו בהרפתקאות של פעם.</p>
          <p>✨ <strong>לוחצים על חפצים זוהרים</strong> — חלקם פותחים מיני־משחקים, ובחלקם החידה נמצאת ממש בתוך החדר.</p>
          <p>🎒 <strong>אוספים פריטים</strong> — מפתחות ורמזים שתצטרכו בהמשך.</p>
          <p>🔐 <strong>היעד הסופי נעול</strong> עד שתסיימו את כל השלבים ותאספו את מה שצריך.</p>
          <hr className="divider" />
          <h3 className="section-title">איך מנקדים?</h3>
          <p>⭐ <strong>בסיס 200 לכל שלב</strong>, בונוס מהירות (עד 100) ובונוסים על משימות בתוך השלב.</p>
          <p>❌ <strong>טעויות ורמזים מורידים נקודות</strong> (רמז עולה 50) — השתמשו בחוכמה!</p>
          <hr className="divider" />
          <h3 className="section-title">איך זוכים בפרסים?</h3>
          <RulesCard />
          <div style={{ height: 8 }} />
          <button type="button" className="btn btn-ghost" style={{ color: 'var(--wood-dark)', boxShadow: 'inset 0 0 0 2px var(--wood)', width: '100%' }} onClick={onBack}>🏠 חזרה הביתה</button>
        </div>
      </div>
    );
  }

  if (phase === 'permissions') {
    const statusText = (s: PermStatus) => s === 'ok' ? 'מוכן ✓' : s === 'warn' ? 'לא נתמך / לא אושר' : 'לא נבדק';
    const statusClass = (s: PermStatus) => s === 'ok' ? 'perm-status ok' : s === 'warn' ? 'perm-status warn' : 'perm-status unknown';
    return (
      <div className="screen-enter" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <Clapper />
        <ScreenTitle emoji="🎬" title="לפני שמתחילים" subtitle="המשחק משתמש בפנס, במצלמה ובמצפן של הטלפון" />
        <div className="card">
          <p className="muted" style={{ marginBottom: 12 }}>לא חייבים לאשר כלום כדי לשחק — הכפתורים כאן רק מכינים את המכשיר לחוויה המלאה.</p>
          <div className="perm-row">
            <span className="perm-icon">🔦</span>
            <div style={{ flex: 1 }}><strong>פנס</strong><div className="perm-status unknown">יידלק אוטומטית בשלב החפצים במכשירים תומכים</div></div>
            <span className="chip chip-mustard">אוטומטי</span>
          </div>
          <div className="perm-row">
            <span className="perm-icon">🧭</span>
            <div style={{ flex: 1 }}><strong>מצפן</strong><div className={statusClass(compassStatus)}>{statusText(compassStatus)}</div></div>
            <button type="button" className="btn btn-teal" onClick={async () => {
              if (needsOrientationPermission()) { const ok = await requestOrientationPermission(); setCompassStatus(ok ? 'ok' : 'warn'); }
              else setCompassStatus('ok');
            }}>הפעל</button>
          </div>
          <div className="perm-row">
            <span className="perm-icon">📷</span>
            <div style={{ flex: 1 }}><strong>מצלמה</strong><div className={statusClass(camStatus)}>{statusText(camStatus)}</div></div>
            <button type="button" className="btn btn-teal" onClick={async () => { const ok = await probeCamera(); setCamStatus(ok ? 'ok' : 'warn'); }}>הפעל</button>
          </div>
          <div style={{ height: 6 }} />
          <button type="button" className="btn btn-coral btn-big" onClick={() => { void startGame(true); }}>התחל משחק ▶</button>
          <div style={{ height: 8 }} />
          {webglOk ? (
            <>
              <button type="button" className="btn btn-teal" style={{ width: '100%' }} data-testid="start-list-mode" onClick={() => { setPrefer2D(true); void startGame(true); }}>📋 התחל בתצוגת רשימה (מהירה וקלה למכשיר חלש)</button>
              <div style={{ height: 8 }} />
            </>
          ) : null}
          <button type="button" className="btn btn-ghost" style={{ color: 'var(--wood-dark)', boxShadow: 'inset 0 0 0 2px var(--wood)', width: '100%' }} onClick={() => setPhase('intro')}>← חזרה</button>
        </div>
      </div>
    );
  }

  if (phase === 'house') {
    const spots = config.stageOrder.map((t, i) => {
      const p = world.placements[t];
      const m = stageLabel(t);
      return {
        stageIndex: i, type: t, title: m.title, emoji: m.emoji,
        room: p?.room ?? 'living', hotspot: p?.hotspot ?? 'sofa',
        mode: (p?.mode ?? 'overlay') as 'overlay' | 'inroom',
        done: doneTypes.has(t),
      };
    });
    const pickupSpots = world.pickups.map((pk) => ({
      id: pk.id, room: pk.room, hotspot: pk.hotspot,
      itemLabel: world.items[pk.itemId]?.label ?? '',
      collected: takenPickups.includes(pk.id),
    }));
    return (
      <div className={webglOk ? undefined : 'screen-enter'} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {use3D ? null : <div className="sh-stagebar"><StatusStrip show={show} coins={purse(show)} /><MuteButton className="sh-round sh-round-s" /></div>}
        {use3D ? null : boxButton}
        {use3D ? null : inventoryBar}
        <PopLayer pop={pop} />
        {use3D ? (
          <Suspense fallback={<div className="card" style={{ textAlign: 'center', fontWeight: 800 }}>טוען את הבית… 🏠</div>}>
            <House3D
              celebrantName={celeb}
              goal={world.goal}
              spots={spots}
              pickups={pickupSpots}
              finalTarget={world.finalTarget}
              finalLockedReason={finalLockedReason}
              onStage={enterStage}
              onPickup={takePickup}
              onFinal={tryFinal}
              inventory={inventory.map((id) => ({ id, label: world.items[id]?.label ?? id, emoji: world.items[id]?.emoji ?? '📦' }))}
              onExit={exitToMenu}
              onInspectItem={setInspect}
              coins={show.coins}
              onCoin={takeCoin}
              hudExtra={<><span className="house3d-inv-chip house3d-coins" data-testid="coin-count"><Coin size={17} /> <b>{purse(show)}</b><small>{show.coins.length}/{COINS.length}</small></span>{boxButton}</>}
              soundButton={<MuteButton className="house3d-exit" />}
              onSwitch2D={() => setPrefer2D(true)}
            />
          </Suspense>
        ) : (
          <HouseList2D
            world={world}
            spots={spots}
            takenPickups={takenPickups}
            finalLockedReason={finalLockedReason}
            coins={show.coins}
            onCoin={takeCoin}
            onStage={enterStage}
            onPickup={takePickup}
            onFinal={tryFinal}
          />
        )}
        {!use3D && webglOk ? <button type="button" className="btn btn-teal" data-testid="switch-3d" onClick={() => setPrefer2D(false)}>🏠 מעבר לבית התלת־ממדי</button> : null}
        {use3D ? null : <button type="button" className="btn btn-ghost" data-testid="exit-menu" onClick={exitToMenu}>{saveFailed ? '↩ יציאה לתפריט (שימו לב: ההתקדמות לא נשמרת במכשיר הזה)' : '↩ יציאה לתפריט (ההתקדמות נשמרת)'}</button>}
        {noticeEl}
        {inspectEl}
      </div>
    );
  }

  if (phase === 'inroom') {
    const placement = world.placements[type];
    const hints = (content as { hints: string[] }).hints ?? [];
    const hintsLeft = hints.length - hintsUsed;
    const hs = placement ? hotspotDef(placement.room, placement.hotspot) : null;
    const label = stageLabel(type);
    /* a stage's score never shows below 0: mistakes beyond what was earned stay in the "טעויות" chip */
    const stageShown = Math.max(0, stagePoints);
    return (
      <div className="screen-enter" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="hud">
          <span className="hud-item"><span className="hud-label">הושלמו</span><span className="hud-value"><Signed text={`${results.length}/${config.stageOrder.length}`} /></span></span>
          <span className="hud-item">{label.emoji} {label.title}</span>
          <span className="hud-item"><span className="hud-label">⏱</span><span className="hud-value">{fmt(elapsed)}</span></span>
          <span className="hud-item"><span className="hud-label">⭐</span><span className="hud-value">{totalScore + stageShown}</span></span>
          <span className="hud-item" data-testid="hud-stage"><span className="hud-label">שלב:</span><span className="hud-value"><Signed text={signed(stageShown)} /></span></span>
          {penaltyShown < 0 ? <span className="hud-item" data-testid="hud-mistakes"><span className="hud-label">טעויות:</span><span className="hud-value"><Signed value={penaltyShown} /></span></span> : null}
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button type="button" className="btn btn-mustard hint-btn" disabled={hintsLeft <= 0} onClick={() => useHint()}>💡 רמז {show.powers.hint > 0 ? 'במתנה' : '−50'}{hintsLeft > 0 ? ` · נותרו ${hintsLeft}` : ''}</button>
          <button type="button" className="btn btn-ghost" data-testid="back-to-house" onClick={backToHouse}>🏠 חזרה לבית</button>
        </div>
        {showBar}
        {inventory.length > 0 ? inventoryBar : null}
        {usedHintsEl}
        {placement?.inRoom ? (
          <InRoomPuzzle
            key={`${type}-${runId}`}
            puzzle={placement.inRoom}
            hotspotLabel={hs?.label ?? ''}
            roomLabel={placement ? roomLabel(placement.room) : ''}
            api={api}
          />
        ) : (
          <div className="card">החידה לא הוגדרה — חזרו לבית ובחרו חפץ אחר.</div>
        )}
        {noticeEl}
        {inspectEl}
      </div>
    );
  }

  if (phase === 'playing') {
    const StagePlayer = meta.Player;
    const label = stageLabel(type);
    const stageShown = Math.max(0, stagePoints);
    const hints = (content as { hints: string[] }).hints ?? [];
    const hintsLeft = hints.length - hintsUsed;
    return (
      <div className="screen-enter" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="hud">
          <span className="hud-item"><span className="hud-label">הושלמו</span><span className="hud-value"><Signed text={`${results.length}/${config.stageOrder.length}`} /></span></span>
          <span className="hud-item">{label.emoji} {label.title}</span>
          <span className="hud-item"><span className="hud-label">⏱</span><span className="hud-value">{fmt(elapsed)}</span></span>
          <span className="hud-item"><span className="hud-label">⭐</span><span className="hud-value">{totalScore + stageShown}</span></span>
          <span className="hud-item" data-testid="hud-stage"><span className="hud-label">שלב:</span><span className="hud-value"><Signed text={signed(stageShown)} /></span></span>
          {penaltyShown < 0 ? <span className="hud-item" data-testid="hud-mistakes"><span className="hud-label">טעויות:</span><span className="hud-value"><Signed value={penaltyShown} /></span></span> : null}
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button type="button" className="btn btn-mustard hint-btn" disabled={hintsLeft <= 0} onClick={() => useHint()}>💡 רמז {show.powers.hint > 0 ? 'במתנה' : '−50'}{hintsLeft > 0 ? ` · נותרו ${hintsLeft}` : ''}</button>
          <button type="button" className="btn btn-ghost" data-testid="back-to-house" onClick={backToHouse}>🏠 חזרה לבית</button>
        </div>
        {showBar}
        <p className="muted" style={{ margin: 0, color: 'rgba(255,246,233,.8)' }}>{saveFailed ? 'חזרה לבית לא מוחקת את המשחק' : 'חזרה לבית שומרת את המשחק'}; השלב הזה יתחיל מחדש, עם הרמזים והטעויות שכבר נספרו.</p>
        {inventory.length > 0 ? inventoryBar : null}
        {usedHintsEl}
        <StagePlayer key={`${stageIdx}-${runId}`} content={content} celebrantName={celeb} api={api} />
        {noticeEl}
      </div>
    );
  }

  if (phase === 'stage-done' && lastResult) {
    const grantedItem = lastGranted ? world.items[lastGranted] : null;
    const doneLabel = stageLabel(lastResult.type);
    const doneInfo = show.stages[lastResult.type] ?? { stars: 1 as const, mistakes: 0, hints: lastResult.hintsUsed };
    return (
      <div className="screen-enter" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <Clapper />
        <ScreenTitle emoji="🎉" title="סיימת את השלב!" subtitle={`${doneLabel.emoji} ${doneLabel.title}`} />
        <div className="sh-done">
          <StageStars info={doneInfo} />
          <p className="sh-why">{starsReason(doneInfo)}</p>
          <div className="big-score">{lastResult.score}</div>
          <p>נקודות בשלב הזה{lastExtra.streak ? ` · 🔥 +${lastExtra.streak} על רצף` : ''}{lastExtra.boost ? ` · 🚀 +${lastExtra.boost} טורבו` : ''}</p>
          <p>⏱ זמן: {fmt(lastResult.seconds)} · 💡 רמזים: {lastResult.hintsUsed}</p>
          {rival ? <Duel rival={rival} config={config} results={results} last={lastResult} /> : null}
        </div>
        {allStagesDone ? null : boxPick(lastResult.type)}
        <div className="card" style={{ textAlign: 'center' }}>
          {grantedItem ? (
            <div className="note" style={{ textAlign: 'center' }}><strong>🎒 קיבלתם לתיק:</strong> {grantedItem.emoji} {grantedItem.label}</div>
          ) : null}
          {config.showAnswers ? (
            <div className="note" style={{ textAlign: 'right' }}><strong>התשובה הנכונה:</strong> {(content as { answerText: string }).answerText}</div>
          ) : null}
          <div style={{ height: 12 }} />
          {allStagesDone ? (
            <>
              <p style={{ fontWeight: 800 }}>🎉 כל השלבים הושלמו! עכשיו אל {world.finalTarget.label} ב{roomLabel(world.finalTarget.room)}…</p>
              <button type="button" className="btn btn-teal btn-big" onClick={() => setPhase('house')}>🏠 חזרה לבית — אל היעד הסופי</button>
            </>
          ) : (
            <button type="button" className="btn btn-teal btn-big" onClick={() => setPhase('house')}>🏠 חזרה לבית</button>
          )}
        </div>
        {noticeEl}
        {inspectEl}
      </div>
    );
  }

  // final
  const finalTally = show.outcome?.tally ?? tally(results, show, rival?.total ?? null);
  return (
    <div className="screen-enter" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <Clapper />
      <ScreenTitle emoji="🏆" title="פתחתם את היעד הסופי!" subtitle={`סיימתם את תיבת הבריחה של ${celeb}`} />
      {myEntry ? <Finale config={config} gid={lid} celebrant={leagueName} tally={finalTally} me={myEntry} league={league} opened={!!show.chest} onOpened={() => patchShow({ chest: true })} onLeague={() => { setPhase('league'); window.scrollTo(0, 0); }} onNext={nextPlayer} /> : null}
      <div className="card" style={{ textAlign: 'center' }}>
        <p style={{ fontWeight: 800, fontSize: 19 }}>🎉 פתחתם את: {world.finalTarget.label} — כל הכבוד!</p>
        <p className="muted" style={{ margin: 0 }}>נקודות מהשלבים (לפני בונוסים)</p>
        <div className="big-score">{totalScore}</div>
        <p data-testid="final-times">🧩 זמן פתרון החידות: <strong>{fmt(totalTime)}</strong> · ⏱ זמן משחק כולל: <strong>{fmt(playSecondsRef.current)}</strong></p>
        <p className="muted" style={{ margin: 0 }}>זמן המשחק הכולל כולל גם שיטוט בבית; זמן שבו הלשונית הייתה ברקע לא נספר.</p>
        <hr className="divider" />
        <div style={{ textAlign: 'right' }}>
          {results.map((r) => (
            <div className="breakdown-row" key={r.type}>
              <span>{stageLabel(r.type).emoji}</span>
              <span style={{ flex: 1 }}>{stageLabel(r.type).title}</span>
              <span className="sh-row-stars" aria-label={`${show.stages[r.type]?.stars ?? 1} כוכבים`}>{'★'.repeat(show.stages[r.type]?.stars ?? 1)}</span>
              <span>⭐ {r.score}</span><span className="muted">{fmt(r.seconds)}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="card">
        <h2 className="section-title">מה למדנו על {celeb}:</h2>
        <ul className="recap-list">
          {results.map((r) => (<li key={r.type}>{(config.contents[r.type] as { answerText: string }).answerText}</li>))}
        </ul>
      </div>
      <button type="button" className="btn btn-coral btn-big" onClick={restart}>🔁 שחק שוב</button>
      <button type="button" className="btn btn-ghost btn-big" onClick={onBack}>🏠 חזרה הביתה</button>
    </div>
  );
}
