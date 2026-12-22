import { useEffect, useState } from 'react';
import type { GameConfig } from '../types';
import { displayName } from '../validation';
import type { LeagueEntry } from '../show/engine';
import { RivalBanner } from '../show/parts';
import { Star } from '../show/art';
import { Icon } from '../ui/icons';
import { SettingsButton } from '../ui/SettingsSheet';
import type { Profile } from '../meta/profile';
import { ROOM_STARS, isOpen, levelOf, liveStreak, roomBest, totalStars } from '../meta/profile';
import { ROOMS, localDate } from '../rooms/rooms';
import type { RoomKey } from '../rooms/rooms';
import { loadRun, runStarted } from '../rooms/run';
import { Scene } from '../rooms/scenes';
import './home.css';

/**
 * v13 lobby: a cinema foyer at night. The personal game is the main feature (photo, title, one brass button);
 * below it, "now showing": the four escape rooms as posters, and today's challenge.
 */
export default function Home({ config, source, progress, hasDraft, otherGame, onCreate, onPlay, onLeague, leader, challenger, profile, onRoom, onDaily, onProfile }: {
  config: GameConfig; source: 'link' | 'own' | 'demo';
  /** unfinished session of this game, if any */
  progress: { done: number; total: number } | null;
  hasDraft: boolean;
  otherGame: { label: string; pick: () => void } | null;
  onCreate: () => void; onPlay: () => void; onLeague: () => void;
  /** best result of this game on this device */
  leader: LeagueEntry | null;
  /** who sent the challenge link, if it is one */
  challenger: LeagueEntry | null;
  profile: Profile; onRoom: (id: RoomKey) => void; onDaily: () => void; onProfile: () => void;
}) {
  const isDemo = source === 'demo'; const isLink = source === 'link';
  const name = displayName(config.celebrantName) || config.celebrantName;
  const [, tick] = useState(0); // a lobby left open past midnight shows the new day when you come back
  useEffect(() => { const on = () => { if (document.visibilityState === 'visible') tick((n) => n + 1); }; document.addEventListener('visibilitychange', on); return () => document.removeEventListener('visibilitychange', on); }, []);
  const lv = levelOf(profile.xp); const today = localDate(); const streak = liveStreak(profile, today); const dailyDone = profile.daily.days[today]; const stars = totalStars(profile);
  return (
    <div className="home bleed screen-enter">
      <header className="home-bar">
        <button type="button" className="home-me" data-testid="home-profile" onClick={onProfile} aria-label={`המסע שלכם: דרגה ${lv.n}, ${lv.title}`}><span className="lv-n">{lv.n}</span><span><b>{lv.title}</b><small>{profile.xp ? `${profile.xp} נקודות ניסיון` : 'המסע מתחיל כאן'}</small></span></button>
        <SettingsButton />
      </header>
      <section className="home-hero">
        <div className="home-photo" aria-hidden="true" />
        <div className="home-hero-in">
          <h1 className="home-title">EscapeMe</h1>
          <p className="home-line">{isLink ? `הוזמנתם לחדר הבריחה של ${name}.` : 'חדר בריחה שלם, עם הסיפור של מי שחוגגים לו.'}</p>
          {challenger ? <RivalBanner rival={challenger} challenge /> : null}
          <div className="home-actions">
            <button type="button" className="btn btn-coral btn-big home-play" onClick={onPlay}><span><b>{progress ? '▶ המשך משחק' : '▶ לשחק'}</b><small data-testid="home-play-sub">המשחק של {name} · {progress ? `הושלמו ${progress.done} מתוך ${progress.total}` : `${config.stageOrder.length} שלבים`}{isDemo ? ' · משחק דוגמה' : ''}</small></span></button>
            {!isLink ? <button type="button" className="btn btn-teal btn-big home-make" data-testid="home-create" onClick={onCreate}><Icon name="pencil" size={22} /><span><b>יצירת משחק משלכם</b><small>{hasDraft ? 'הטיוטה שמורה, ממשיכים ממנה' : 'לבת מצווה, ליום הולדת או סתם לחברים'}</small></span></button> : null}
            <div className="home-row"><button type="button" className="btn btn-ghost" data-testid="home-league" onClick={onLeague}><Icon name="trophy" size={19} /> טבלת האלופים{leader ? ` · ${leader.name} ${leader.total}` : ''}</button>
              {otherGame ? <button type="button" className="btn btn-ghost" data-testid="home-other-game" onClick={otherGame.pick}>מעבר אל: {otherGame.label}</button> : null}</div>
            {isLink ? <button type="button" className="home-create-link" data-testid="home-create-link" onClick={onCreate}>{hasDraft ? 'רוצים ליצור משחק משלכם? ממשיכים את הטיוטה' : 'רוצים ליצור משחק משלכם?'}</button> : null}
          </div>
        </div>
      </section>
      <section className="home-now" aria-labelledby="now">
        <div className="home-now-head"><h2 id="now">חדרי הבריחה</h2><p><Star on size={20} /> {stars} מתוך {ROOMS.length * ROOM_STARS}</p></div>
        <button type="button" className={`daily-card${dailyDone !== undefined ? ' done' : ''}`} data-testid="home-daily" onClick={onDaily}>
          <span className="daily-cal" aria-hidden="true"><small>{new Intl.DateTimeFormat('he-IL', { month: 'short' }).format(new Date())}</small><b>{new Date().getDate()}</b></span>
          <span><b>האתגר היומי</b><small>{dailyDone !== undefined ? `בוצע: ${dailyDone} מתוך 9 כוכבים. מחר יש חדש.` : 'שלוש חידות קצרות, אותן חידות לכולם'}</small></span>
          {streak > 0 ? <em aria-label={`${streak} ימים ברצף`}><Icon name="flame" size={20} /> {streak}</em> : <Icon name="next" size={22} />}
        </button>
        <ul className="posters">{ROOMS.map((r) => { const open = isOpen(profile, r.id); const best = roomBest(profile, r.id); const going = open && runStarted(loadRun(r.id)); return (
          <li key={r.id}><button type="button" className={`poster${open ? '' : ' locked'}`} data-testid={`room-${r.id}`} aria-disabled={!open} aria-label={open ? `${r.title}, ${best} מתוך ${ROOM_STARS} כוכבים${going ? ', סיבוב פתוח' : ''}` : `${r.title}: נעול. נפתח עם ${r.needStars} כוכבים, יש לכם ${stars}`} onClick={() => { if (open) onRoom(r.id); }}>
            <Scene room={r.id} /><span className="poster-t"><b>{r.title}</b><small>{r.tagline}</small></span>
            {open ? <span className="poster-s">{going ? 'סיבוב פתוח' : best ? <><Star on size={18} /> {best}/{ROOM_STARS}</> : `${r.minutes} דק׳`}</span> : <span className="poster-lock"><Icon name="lock" size={30} /><b>{r.needStars - stars === 1 ? 'עוד כוכב אחד' : `עוד ${r.needStars - stars} כוכבים`}</b></span>}</button></li>); })}</ul>
      </section>
      <p className="home-foot">EscapeMe · כל ההתקדמות נשמרת במכשיר הזה בלבד</p>
    </div>
  );
}
