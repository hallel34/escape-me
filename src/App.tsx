import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { GameConfig } from './types';
import { DEMO_CONFIG } from './demo';
import {
  LOAD_NOTICE_TEXT, clearCorruptBackup, corruptBackup, gameId, leagueId, loadDraft, loadLastGood, loadLinkGame, loadSession,
  normalizeConfig, saveLastGood,
  flushDraft,
} from './store';
import type { LeagueEntry } from './show/engine';
import { addToLeague, decodeResult, loadLeague, splitHash } from './show/engine';
import Home from './components/Home';
import { loadProfile } from './meta/profile';
import type { RoomKey } from './rooms/rooms';
import { ROOMS, roomById } from './rooms/rooms';
import ErrorBoundary from './components/ErrorBoundary';

// every screen behind the lobby is its own download: the first page stays light
const Creator = lazy(() => import('./components/Creator'));
const Player = lazy(() => import('./components/Player'));
const RoomPlay = lazy(() => import('./rooms/RoomPlay'));
const DailyPlay = lazy(() => import('./rooms/DailyPlay'));
const ProfileScreen = lazy(() => import('./meta/ProfileScreen'));

type Screen = 'home' | 'creator' | 'player' | 'room' | 'daily' | 'profile';
type Active = 'link' | 'own' | 'demo';
interface Banner { kind: 'error' | 'warn'; text: string; backup?: boolean }

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** The director's own work: the draft (any state) and its latest playable version. */
function readOwn() {
  const d = loadDraft();
  const ready = d.draft ? normalizeConfig(d.draft) : null;
  return { draft: d.draft, step: d.step, notice: d.notice, own: ready ?? loadLastGood() };
}

export default function App() {
  const boot = useMemo(() => {
    const link = loadLinkGame();
    const mine = readOwn();
    const banners: Banner[] = [];
    if (link.notice) banners.push({ kind: 'error', text: LOAD_NOTICE_TEXT[link.notice] });
    if (mine.notice) banners.push({ kind: 'warn', text: LOAD_NOTICE_TEXT[mine.notice], backup: mine.notice === 'saved-corrupt' });
    // a challenge link carries results: the first one is the challenger, all of them join this game's table
    let challenger: LeagueEntry | null = null;
    if (link.game) {
      const gid = leagueId(link.game);
      const entries = splitHash(window.location.hash).codes.flatMap((c) => { const r = decodeResult(gid, c); return r.ok ? [r.entry] : []; });
      if (entries.length) { addToLeague(gid, entries); challenger = entries[0]; }
    }
    return { challenger, link: link.game, mine, banners, brokenLink: !!link.notice };
  }, []);
  // A game opened from a link is played from memory — it is never written over the director's draft (QA-14).
  const [linkGame] = useState<GameConfig | null>(boot.link);
  const [own, setOwn] = useState<GameConfig | null>(boot.mine.own);
  const [draft, setDraft] = useState<{ config: GameConfig | null; step: number }>({ config: boot.mine.draft, step: boot.mine.step });
  // a broken link always lands on the demo, so the banner's promise matches the screen
  const [active, setActive] = useState<Active>(boot.link ? 'link' : boot.brokenLink ? 'demo' : boot.mine.own ? 'own' : 'demo');
  const [screen, setScreen] = useState<Screen>('home');
  const [room, setRoom] = useState<RoomKey>('library');
  const [league, setLeague] = useState(false);
  const [banners, setBanners] = useState<Banner[]>(boot.banners);

  // A link pasted into an already-open tab only changes the hash: nothing is remounted, so the link would be ignored.
  useEffect(() => {
    const onHash = () => { if (window.location.hash.startsWith('#g=')) window.location.reload(); };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  /* The browser's back button leaves a screen for the lobby instead of leaving the site (progress is stored by the screen itself). */
  const go = useCallback((s: Screen) => {
    if (s !== 'home') { try { if ((window.history.state as { esc?: string } | null)?.esc) window.history.replaceState({ esc: s }, ''); else window.history.pushState({ esc: s }, ''); } catch { /* sandboxed page */ } }
    setScreen(s); window.scrollTo(0, 0);
  }, []);
  const goHome = useCallback(() => {
    if ((window.history.state as { esc?: string } | null)?.esc) window.history.back(); else { setScreen('home'); window.scrollTo(0, 0); }
  }, []);
  useEffect(() => {
    // a refresh always lands in the lobby, so an old marker must not be taken for an open screen
    try { if (window.history.state) window.history.replaceState(null, ''); } catch { /* sandboxed page */ }
    const onPop = () => { if (!(window.history.state as { esc?: string } | null)?.esc) { refreshOwnRef.current(); setScreen('home'); window.scrollTo(0, 0); } }; window.addEventListener('popstate', onPop); 
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const demo = useMemo(() => clone(DEMO_CONFIG), []);
  const config = active === 'link' && linkGame ? linkGame : active === 'own' && own ? own : demo;
  const session = screen === 'home' ? loadSession(gameId(config)) : null;

  const refreshOwn = useCallback(() => {
    flushDraft(); // the last keystrokes in the director may still be waiting for the autosave
    const m = readOwn();
    setDraft({ config: m.draft, step: m.step });
    setOwn(m.own);
    return m;
  }, []);

  const refreshOwnRef = useRef<() => void>(() => undefined);
  refreshOwnRef.current = () => { const m = refreshOwn(); if (active !== 'link') setActive(m.own && (screen === 'creator' || active === 'own') ? 'own' : 'demo'); };

  const handleReady = (c: GameConfig, play: boolean) => {
    saveLastGood(c); // Creator already reported its own save result; this is the playable snapshot
    setOwn(c); setActive('own');
    if (play) { setLeague(false); go('player'); }
  };

  const downloadCorrupt = () => {
    const raw = corruptBackup();
    if (!raw) return;
    const url = URL.createObjectURL(new Blob([raw], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = 'escapeme-damaged-backup.json'; a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="app-shell">
      {(screen === 'home' || screen === 'creator') && banners.map((b) => (
        <div key={b.text} className={`app-banner app-banner-${b.kind}`} role="alert" data-testid="app-banner">
          <span>{b.kind === 'error' ? '⚠️' : '💾'} {b.text}</span>
          {b.backup ? <button type="button" className="btn btn-green" data-testid="download-corrupt" onClick={downloadCorrupt}>⬇ הורדת הגיבוי</button> : null}
          <button type="button" className="icon-btn" aria-label="סגירת ההודעה" onClick={() => { if (b.backup) clearCorruptBackup(); setBanners((list) => list.filter((x) => x !== b)); }}>✕</button>
        </div>
      ))}
      <ErrorBoundary key={screen} onReset={() => { refreshOwn(); setScreen('home'); }}>
        <Suspense fallback={<div className="screen-wait" role="status">טוענים…</div>}>
        {screen === 'home' && (
          <Home
            config={config}
            source={active}
            progress={session && !session.finished && session.results.length + session.inventory.length + Object.keys(session.carry).length + (session.show?.coins?.length ?? 0) > 0 ? { done: session.results.length, total: config.stageOrder.length } : null}
            hasDraft={!!draft.config}
            otherGame={active === 'link' && own ? { label: `המשחק שיצרתי (${own.celebrantName})`, pick: () => setActive('own') } : active !== 'link' && linkGame ? { label: `המשחק מהקישור (${linkGame.celebrantName})`, pick: () => setActive('link') } : null}
            onCreate={() => go('creator')}
            onPlay={() => { setLeague(false); go('player'); }}
            onLeague={() => { setLeague(true); go('player'); }}
            leader={loadLeague(leagueId(config))[0] ?? null}
            challenger={active === 'link' ? boot.challenger : null}
            profile={loadProfile()} onRoom={(id) => { setRoom(id); go('room'); }} onDaily={() => go('daily')} onProfile={() => go('profile')}
          />
        )}
        {screen === 'creator' && (
          <Creator
            initial={draft.config ?? own ?? demo}
            initialStep={draft.config ? draft.step : 0}
            onSave={(c) => handleReady(c, false)}
            onPlay={(c) => handleReady(c, true)}
            onBack={() => { const m = refreshOwn(); if (active !== 'link') setActive(m.own ? 'own' : 'demo'); goHome(); }}
          />
        )}
        {screen === 'room' && (() => { const i = ROOMS.findIndex((r) => r.id === room); const next = ROOMS[i + 1]; return (
          <RoomPlay key={room} room={roomById(room) ?? ROOMS[0]} next={next ?? null} onExit={goHome} onNext={() => { if (next) setRoom(next.id); }} />); })()}
        {screen === 'daily' && <DailyPlay onExit={goHome} />}
        {screen === 'profile' && <ProfileScreen onBack={goHome} onPlay={goHome} />}
        {screen === 'player' && (
          <Player key={gameId(config)} config={config} openLeague={league} challengerId={active === 'link' ? boot.challenger?.id ?? null : null} onBack={goHome} />
        )}
        </Suspense>
      </ErrorBoundary>
    </div>
  );
}
