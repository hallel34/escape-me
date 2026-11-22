import type { GameConfig } from '../types';
import { displayName } from '../validation';
import './home.css';

/**
 * v2 home — stepping up to the studio door.
 * A full-bleed photoreal scene (generated studio interior, warm lamplight, the
 * door ajar) with the title on a lit brass marquee and two tactile plaques.
 * No flat gradient, no emoji hero — the place itself is the invitation.
 */
export default function Home({ config, source, progress, hasDraft, otherGame, onCreate, onPlay }: {
  config: GameConfig; source: 'link' | 'own' | 'demo';
  /** unfinished session of this game, if any */
  progress: { done: number; total: number } | null;
  hasDraft: boolean;
  otherGame: { label: string; pick: () => void } | null;
  onCreate: () => void; onPlay: () => void;
}) {
  const isDemo = source === 'demo';
  const isLink = source === 'link';
  const name = displayName(config.celebrantName) || config.celebrantName;
  return (
    <div className="home-scene screen-enter">
      <div className="home-photo" aria-hidden="true" />
      <div className="home-shade" aria-hidden="true" />
      <div className="home-content">
        <header className="home-marquee">
          <div className="home-bulbs" aria-hidden="true" />
          <p className="home-kicker">תיבת בריחה דיגיטלית לבת מצווה</p>
          <h1 className="home-title">EscapeMe</h1>
          <p className="home-line">
            הדלת כבר חורקת ונפתחת…
            <br />
            החדר של {name} מחכה לכם בפנים.
          </p>
          <div className="home-bulbs" aria-hidden="true" />
        </header>

        <div className="home-actions">
          {isDemo ? <span className="home-chip">משחק דוגמה</span> : source === 'link' ? <span className="home-chip">משחק שקיבלתם בקישור</span> : null}
          {!isLink ? <button type="button" className="btn-plaque btn-plaque-brass" data-testid="home-create" onClick={onCreate}>
            <span className="btn-plaque-label">במאי · יצירת משחק</span>
            <span className="btn-plaque-sub">{hasDraft ? 'ממשיכים מהמקום שבו עצרתם — הטיוטה שמורה' : 'בונים את חדר הבריחה שלכם — תוך דקות'}</span>
          </button> : null}
          <button type="button" className="btn-plaque btn-plaque-wood" onClick={onPlay}>
            <span className="btn-plaque-label">{progress ? '▶ המשך משחק' : '▶ לשחק'}</span>
            <span className="btn-plaque-sub" data-testid="home-play-sub">המשחק של {name} · {progress ? `הושלמו ${progress.done} מתוך ${progress.total}` : `${config.stageOrder.length} שלבים`}</span>
          </button>
          {otherGame ? <button type="button" className="btn btn-ghost" data-testid="home-other-game" onClick={otherGame.pick}>↔ מעבר אל: {otherGame.label}</button> : null}
          {isLink ? <button type="button" className="home-create-link" data-testid="home-create-link" onClick={onCreate}>{hasDraft ? 'רוצים ליצור משחק משלכם? ממשיכים את הטיוטה' : 'רוצים ליצור משחק משלכם?'}</button> : null}
          <p className="home-foot">נוצר באהבה לחגיגת בת המצווה · EscapeMe</p>
        </div>
      </div>
    </div>
  );
}
