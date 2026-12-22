import { useState } from 'react';
import { BADGES, ROOM_STARS, liveStreak, loadProfile, roomBest, skillAdvice, totalStars } from './profile';
import { ROOMS, localDate } from '../rooms/rooms';
import { SKILL_NAME } from '../rooms/puzzles';
import type { Skill } from '../rooms/puzzles';
import { mmss } from '../rooms/PuzzleScreen';
import { LevelBar } from './Reward';
import { Medal } from './Medal';
import { Icon } from '../ui/icons';
import { SettingsButton } from '../ui/SettingsSheet';
import { Star } from '../show/art';
import '../rooms/rooms.css';

export default function ProfileScreen({ onBack, onPlay }: { onBack: () => void; onPlay: () => void }) {
  const [p] = useState(loadProfile); const today = localDate(); const got = BADGES.filter((b) => p.badges[b.id]).length; const advice = skillAdvice(p);
  const when = (at: number) => new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'numeric' }).format(at);
  return (
    <div className="wide prof screen-enter" data-testid="profile">
      <div className="intro-top"><button type="button" className="ui-icon" aria-label="חזרה ללובי" onClick={onBack}><Icon name="back" /></button><SettingsButton /></div>
      <h1>המסע שלכם</h1>
      <LevelBar xp={p.xp} />
      <dl className="room-stats prof-stats"><div><dt>כוכבים בחדרים</dt><dd>{totalStars(p)}<small>/{ROOMS.length * ROOM_STARS}</small></dd></div><div><dt>ימים ברצף</dt><dd>{liveStreak(p, today)}<small>שיא {p.daily.best}</small></dd></div><div><dt>חידות שנפתרו</dt><dd>{Object.values(p.kinds).reduce((a, n) => a + (n ?? 0), 0)}</dd></div></dl>
      <div className="prof-cols">
        <section className="panel"><h2>כישורים</h2>
          {Object.keys(p.skills).length === 0 ? <p className="muted">פתרו חידה ראשונה, ונראה כאן במה אתם חזקים.</p> : <ul className="skills">{(Object.keys(SKILL_NAME) as Skill[]).map((k) => { const s = p.skills[k]; const v = s ? Math.round((s.perfect / s.solved) * 100) : 0; return <li key={k}><span>{SKILL_NAME[k]}</span><div className="lv-bar" role="img" aria-label={s ? `${s.perfect} מתוך ${s.solved} בלי טעויות` : 'עוד לא נוסה'}><i style={{ width: `${v}%` }} /></div><small>{s ? `${s.perfect}/${s.solved}` : '–'}</small></li>; })}</ul>}
          {Object.keys(p.skills).length ? <p className="muted">כמה חידות פתרתם בלי טעות ובלי רמז. {advice}</p> : null}</section>
        <section className="panel"><h2>החדרים</h2><ul className="prof-rooms">{ROOMS.map((r) => <li key={r.id}><span>{r.title}</span><b>{roomBest(p, r.id)}/{ROOM_STARS}</b><Star on={roomBest(p, r.id) > 0} size={20} /></li>)}</ul></section>
        <section className="panel prof-badges"><h2>הישגים <small>{got} מתוך {BADGES.length}</small></h2><ul>{BADGES.map((b) => <li key={b.id} className={p.badges[b.id] ? 'on' : ''}><Medal id={b.id} on={!!p.badges[b.id]} /><b>{b.title}</b><span>{b.text}</span></li>)}</ul></section>
        <section className="panel"><h2>היסטוריה</h2>{p.history.length === 0 ? <div className="empty"><p className="muted">עוד לא סיימתם משחק. החדר הראשון מחכה.</p><button type="button" className="btn btn-coral" onClick={onPlay}>לבחירת חדר</button></div> : <ul className="hist">{p.history.slice(0, 15).map((h) => <li key={`${h.at}-${h.title}`}><time>{when(h.at)}</time><span>{h.title}{h.note ? <small> · {h.note}</small> : null}</span><b>{h.stars}/{h.max}</b><small>{mmss(h.seconds)}</small></li>)}</ul>}</section>
      </div>
      <p className="prof-foot">ההתקדמות נשמרת רק בדפדפן הזה. היא לא עוברת למכשיר אחר, ומחיקת נתוני הגלישה מוחקת אותה.</p>
    </div>
  );
}
