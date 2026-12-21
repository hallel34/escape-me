import { useCallback, useEffect, useMemo, useState } from 'react';
import type { GameConfig } from './types';
import { DEMO_CONFIG } from './demo';
import {
  LOAD_NOTICE_TEXT, clearCorruptBackup, corruptBackup, gameId, leagueId, loadDraft, loadLastGood, loadLinkGame, loadSession,
  normalizeConfig, saveLastGood,
} from './store';
import type { LeagueEntry } from './show/engine';
import { addToLeague, decodeResult, loadLeague, splitHash } from './show/engine';
import Home from './components/Home';
import Creator from './components/Creator';
import Player from './components/Player';
import ErrorBoundary from './components/ErrorBoundary';

type Screen = 'home' | 'creator' | 'player';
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
  const [league, setLeague] = useState(false);
  const [banners, setBanners] = useState<Banner[]>(boot.banners);
  const [, setTick] = useState(0);

  // A link pasted into an already-open tab only changes the hash: nothing is remounted, so the link would be ignored.
  useEffect(() => {
    const onHash = () => { if (window.location.hash.startsWith('#g=')) window.location.reload(); };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const demo = useMemo(() => clone(DEMO_CONFIG), []);
  const config = active === 'link' && linkGame ? linkGame : active === 'own' && own ? own : demo;
  const session = screen === 'home' ? loadSession(gameId(config)) : null;

  const refreshOwn = useCallback(() => {
    const m = readOwn();
    setDraft({ config: m.draft, step: m.step });
    setOwn(m.own);
    return m;
  }, []);

  const handleReady = (c: GameConfig, play: boolean) => {
    saveLastGood(c); // Creator already reported its own save result; this is the playable snapshot
    setOwn(c); setActive('own');
    if (play) { setLeague(false); setScreen('player'); }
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
      {screen !== 'player' && banners.map((b) => (
        <div key={b.text} className={`app-banner app-banner-${b.kind}`} role="alert" data-testid="app-banner">
          <span>{b.kind === 'error' ? '⚠️' : '💾'} {b.text}</span>
          {b.backup ? <button type="button" className="btn btn-green" data-testid="download-corrupt" onClick={downloadCorrupt}>⬇ הורדת הגיבוי</button> : null}
          <button type="button" className="icon-btn" aria-label="סגירת ההודעה" onClick={() => { if (b.backup) clearCorruptBackup(); setBanners((list) => list.filter((x) => x !== b)); }}>✕</button>
        </div>
      ))}
      <ErrorBoundary onReset={() => { refreshOwn(); setScreen('home'); }}>
        {screen === 'home' && (
          <Home
            config={config}
            source={active}
            progress={session && !session.finished && session.results.length + session.inventory.length + Object.keys(session.carry).length + (session.show?.coins?.length ?? 0) > 0 ? { done: session.results.length, total: config.stageOrder.length } : null}
            hasDraft={!!draft.config}
            otherGame={active === 'link' && own ? { label: `המשחק שיצרתי (${own.celebrantName})`, pick: () => setActive('own') } : active !== 'link' && linkGame ? { label: `המשחק מהקישור (${linkGame.celebrantName})`, pick: () => setActive('link') } : null}
            onCreate={() => setScreen('creator')}
            onPlay={() => { setLeague(false); setScreen('player'); }}
            onLeague={() => { setLeague(true); setScreen('player'); }}
            leader={loadLeague(leagueId(config))[0] ?? null}
            challenger={active === 'link' ? boot.challenger : null}
          />
        )}
        {screen === 'creator' && (
          <Creator
            initial={draft.config ?? own ?? demo}
            initialStep={draft.config ? draft.step : 0}
            onSave={(c) => handleReady(c, false)}
            onPlay={(c) => handleReady(c, true)}
            onBack={() => { const m = refreshOwn(); if (active !== 'link') setActive(m.own ? 'own' : 'demo'); setScreen('home'); }}
          />
        )}
        {screen === 'player' && (
          <Player key={gameId(config)} config={config} openLeague={league} challengerId={active === 'link' ? boot.challenger?.id ?? null : null} onBack={() => { setTick((t) => t + 1); setScreen('home'); }} />
        )}
      </ErrorBoundary>
    </div>
  );
}
