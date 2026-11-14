import { useMemo, useState } from 'react';
import type { GameConfig } from './types';
import { LOAD_NOTICE_TEXT, SAVE_ERROR_TEXT, loadConfig, saveConfig } from './store';
import Home from './components/Home';
import Creator from './components/Creator';
import Player from './components/Player';

type Screen = 'home' | 'creator' | 'player';

export default function App() {
  const initial = useMemo(() => {
    const { config, source, notice } = loadConfig();
    const banners: { kind: 'error' | 'warn'; text: string }[] = [];
    if (notice) banners.push({ kind: notice.startsWith('link') ? 'error' : 'warn', text: LOAD_NOTICE_TEXT[notice] });
    if (source === 'hash') {
      const r = saveConfig(config);
      if (!r.ok) banners.push({ kind: 'warn', text: SAVE_ERROR_TEXT[r.reason] });
    }
    return { config, source, banners };
  }, []);
  const [banners, setBanners] = useState(initial.banners);
  const persist = (c: GameConfig) => {
    const r = saveConfig(c);
    if (!r.ok) setBanners((b) => [...b.filter((x) => x.text !== SAVE_ERROR_TEXT[r.reason]), { kind: 'warn', text: SAVE_ERROR_TEXT[r.reason] }]);
  };
  const [config, setConfig] = useState<GameConfig>(initial.config);
  const [screen, setScreen] = useState<Screen>('home');
  const isDemo = initial.source === 'demo';

  const handleSave = (c: GameConfig) => { persist(c); setConfig(c); };
  const handlePlayFromCreator = (c: GameConfig) => { persist(c); setConfig(c); setScreen('player'); };

  return (
    <div className="app-shell">
      {screen !== 'player' && banners.map((b) => (
        <div key={b.text} className={`app-banner app-banner-${b.kind}`} role="alert" data-testid="app-banner">
          <span>{b.kind === 'error' ? '⚠️' : '💾'} {b.text}</span>
          <button type="button" className="icon-btn" aria-label="סגירה" onClick={() => setBanners((list) => list.filter((x) => x !== b))}>✕</button>
        </div>
      ))}
      {screen === 'home' && (
        <Home config={config} isDemo={isDemo} onCreate={() => setScreen('creator')} onPlay={() => setScreen('player')} />
      )}
      {screen === 'creator' && (
        <Creator initial={config} onSave={handleSave} onPlay={handlePlayFromCreator} onBack={() => setScreen('home')} />
      )}
      {screen === 'player' && (
        <Player config={config} onBack={() => setScreen('home')} />
      )}
    </div>
  );
}
