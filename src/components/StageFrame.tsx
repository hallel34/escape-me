import { useEffect } from 'react';
import { Signed, signed } from './ui';
import { Icon } from '../ui/icons';
import { SettingsButton } from '../ui/SettingsSheet';
import { Coin } from '../show/art';
import { StatusStrip } from '../show/parts';
import type { ShowState } from '../show/engine';
import { HINT_COINS } from '../show/engine';

const fmt = (sec: number) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;

/**
 * The frame around every puzzle of a personal game (v13). On a phone: one sticky bar + one tool row, so the puzzle itself
 * starts ~110px from the top (it used to be ~250). On a wide screen the tools, hints and bag move to a side column.
 */
export default function StageFrame(p: {
  title: string; emoji: string; done: number; total: number; elapsed: number; score: number; stageScore: number; penalty: number;
  hintsLeft: number; hints: string[]; show: ShowState; coins: number; canBuyHint: boolean; note?: string;
  onHint: (withCoins: boolean) => void; onBack: () => void; bag: React.ReactNode; children: React.ReactNode;
}) {
  // a stage always opens from its top: the tapped spot may have been far down the room list
  useEffect(() => { window.scrollTo(0, 0); }, []);
  return (
    <div className="frame wide">
      <header className="hud frame-bar">
        <button type="button" className="ui-icon" data-testid="back-to-house" aria-label="חזרה לבית" onClick={p.onBack}><Icon name="back" /></button>
        <div className="frame-title"><b><span aria-hidden="true">{p.emoji}</span> {p.title}</b>
          <span className="frame-dots" role="img" aria-label={`הושלמו ${p.done} מתוך ${p.total}`}>{Array.from({ length: p.total }, (_, i) => <i key={i} className={i < p.done ? 'on' : i === p.done ? 'now' : ''} />)}</span></div>
        <span className="frame-num" title="זמן בשלב"><Icon name="clock" size={17} /><b>{fmt(p.elapsed)}</b></span>
        <span className="frame-num" title="ניקוד"><Icon name="star" size={17} /><b>{p.score}</b></span>
      </header>
      <aside className="frame-side">
        <div className="frame-tools">
          <button type="button" className="btn btn-hint hint-btn" disabled={p.hintsLeft <= 0} onClick={() => p.onHint(false)}><Icon name="bulb" size={19} /> רמז {p.show.powers.hint > 0 ? 'במתנה' : '−50'}{p.hintsLeft > 0 ? ` · נותרו ${p.hintsLeft}` : ''}</button>
          {p.canBuyHint ? <button type="button" className="sh-buy" data-testid="buy-hint" onClick={() => p.onHint(true)}>רמז ב־{HINT_COINS} <Coin size={18} /></button> : null}
          <SettingsButton />
        </div>
        <div className="frame-status">
          <span className="sh-pill" data-testid="hud-stage"><span className="hud-label">שלב:</span> <b><Signed text={signed(p.stageScore)} /></b></span>
          {p.penalty < 0 ? <span className="sh-pill sh-pill-bad" data-testid="hud-mistakes"><span className="hud-label">טעויות:</span> <b><Signed value={p.penalty} /></b></span> : null}
          <StatusStrip show={p.show} coins={p.coins} />
        </div>
        {p.hints.length > 0 ? <div className="hint-bubble pop-in" data-testid="used-hints">{p.hints.map((h, i) => <div key={i}><Icon name="bulb" size={17} /> <span>{h}</span></div>)}</div> : null}
        {p.bag}
        {p.note ? <p className="frame-note">{p.note}</p> : null}
      </aside>
      <main className="frame-main">{p.children}</main>
    </div>
  );
}
