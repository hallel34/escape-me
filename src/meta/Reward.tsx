import { useEffect, useState } from 'react';
import confetti from 'canvas-confetti';
import type { Gains, Profile } from './profile';
import { BADGES, levelOf } from './profile';
import { ROOMS } from '../rooms/rooms';
import { CountUp } from '../show/parts';
import { Icon } from '../ui/icons';
import { Medal } from './Medal';
import { calmMotion } from '../lib/settings';
import { sfx } from '../lib/sfx';

export function LevelBar({ xp, from }: { xp: number; from?: number }) {
  const l = levelOf(xp); const pct = (v: number) => (l.to === null ? 100 : Math.max(0, Math.min(100, ((v - l.from) / (l.to - l.from)) * 100)));
  const [w, setW] = useState(() => pct(calmMotion() || from === undefined ? xp : from)); const end = pct(xp);
  useEffect(() => { const t = window.setTimeout(() => setW(end), 350); return () => window.clearTimeout(t); }, [end]);
  return (
    <div className="lv" data-testid="level" data-level={l.n}><span className="lv-n">{l.n}</span>
      <div><p><b>{l.title}</b><small>{l.to === null ? 'הדרגה הגבוהה ביותר' : `עוד ${l.to - xp} נקודות ניסיון לדרגה ${l.n + 1}`}</small></p><div className="lv-bar" role="progressbar" aria-label="התקדמות לדרגה הבאה" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(end)}><i style={{ width: `${w}%` }} /></div></div></div>
  );
}
/** What this run gave: every line is a real reason, nothing is random. */
export function RewardPanel({ gains, profile, saved }: { gains: Gains; profile: Profile; saved: boolean }) {
  const up = levelOf(profile.xp).n > levelOf(gains.before).n;
  useEffect(() => {
    if (gains.repeat) return; const ts = [window.setTimeout(() => (up ? sfx.level() : sfx.streak()), 700)];
    if ((up || gains.badges.length) && !calmMotion()) ts.push(window.setTimeout(() => { try { void confetti({ disableForReducedMotion: true, zIndex: 200, particleCount: 80, spread: 80, origin: { y: 0.5 }, colors: ['#F7D793', '#E0AE57', '#F6EDDF', '#8E1D31'] }); } catch { /* decoration */ } }, 800));
    return () => ts.forEach((t) => window.clearTimeout(t));
  }, [gains, up]);
  return (
    <section className="panel rw" data-testid="reward" data-xp={gains.xp}>
      <div className="rw-head"><h2>{gains.repeat ? 'הניסיון על הסיבוב הזה כבר נספר' : <>+<CountUp to={gains.xp} delay={300} /> נקודות ניסיון</>}</h2></div>
      {gains.lines.length ? <ul>{gains.lines.map((l) => <li key={l.text}><span>{l.text}</span><b>+{l.xp}</b></li>)}</ul> : null}
      {up ? <p className="rw-up"><Icon name="trophy" size={22} /> עליתם לדרגה {levelOf(profile.xp).n}: {levelOf(profile.xp).title}</p> : null}
      <LevelBar xp={profile.xp} from={gains.before} />
      {gains.badges.map((b) => { const m = BADGES.find((x) => x.id === b); return m ? <div className="rw-badge pop-in" key={b}><Medal id={b} on /><span><small>הישג חדש</small><b>{m.title}</b>{m.text}</span></div> : null; })}
      {gains.opened.map((id) => <p className="rw-up" key={id}><Icon name="unlock" size={22} /> נפתח חדר חדש: {ROOMS.find((r) => r.id === id)?.title}</p>)}
      {!saved ? <p className="rw-warn">הדפדפן חוסם שמירה, ולכן ההתקדמות תישאר רק עד שתסגרו את הדף.</p> : null}
    </section>
  );
}
