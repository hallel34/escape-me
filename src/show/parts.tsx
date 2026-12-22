import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import confetti from 'canvas-confetti';
import type { GameConfig, StageResult } from '../types';
import { Avatar, Chest, Coin, GiftBox, Star, Trophy } from './art';
import type { LeagueEntry, Power, ShowState, StageShow, Tally } from './engine';
import { AVATARS, BOOST_POINTS, COIN_POINTS, MEDALS, NAME_MAX, POWER_META, TIER_META, boxesFor, decodeResult, encodeResult, prizeText, rank, tierFor } from './engine';
import { shareCertificate, shareText } from './certificate';
import { isMuted, setMuted, sfx } from '../lib/sfx';
import { buzz } from '../lib/device';
import { calmMotion } from '../lib/settings';
import { Icon } from '../ui/icons';
import { encodeConfig, stripHeavy } from '../store';
import './show.css';

export const calm = calmMotion;
const boom = (o: confetti.Options) => { if (calmMotion()) return; try { void confetti({ disableForReducedMotion: true, zIndex: 200, colors: ['#F6CE6B', '#FFF3C2', '#E4572E', '#1F8A8C', '#C2354F'], ...o }); } catch { /* decoration only */ } };
const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

export function CountUp({ to, ms = 1100, delay = 0 }: { to: number; ms?: number; delay?: number }) {
  const [v, setV] = useState(() => (calm() ? to : 0));
  useEffect(() => {
    if (calm()) { setV(to); return; }
    let raf = 0; const t0 = performance.now() + delay;
    const step = (t: number) => { const k = Math.min(1, Math.max(0, (t - t0) / ms)); setV(Math.round(to * (1 - (1 - k) ** 3))); if (k < 1) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to, ms, delay]);
  return <span className="sh-num"><span aria-hidden="true">{v}</span><span className="sh-sr">{to}</span></span>;
}

export function MuteButton({ className = 'icon-btn' }: { className?: string }) {
  const [m, setM] = useState(isMuted());
  return <button type="button" className={className} data-testid="mute" aria-pressed={m} aria-label={m ? 'הפעלת הצלילים' : 'השתקת הצלילים'} onClick={() => { setMuted(!m); setM(!m); }}><Icon name={m ? 'mute' : 'sound'} size={20} /></button>;
}

/** Who is playing: name + mascot. The name is optional, an empty one is shown as "אורחים". */
export function PlayerCard({ name, avatar, onChange }: { name: string; avatar: number; onChange: (n: string, a: number) => void }) {
  return (
    <section className="sh-ticket" aria-label="כרטיס כניסה">
      <div className="sh-ticket-main">
        <p className="sh-kicker">כרטיס כניסה</p>
        <label className="sh-ticket-name"><span>מי משחק?</span>
          <input data-testid="player-name" value={name} maxLength={NAME_MAX} placeholder="שם או שם הקבוצה" autoComplete="off" enterKeyHint="done" onChange={(e) => onChange(e.target.value, avatar)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
        </label>
        <div className="sh-avas" role="radiogroup" aria-label="בחירת קמע">
          {AVATARS.map((a, i) => <button key={a} type="button" role="radio" aria-checked={i === avatar} aria-label={`קמע ${a}`} onClick={() => { sfx.tick(); onChange(name, i); }}><Avatar i={i} size={36} /></button>)}
        </div>
      </div>
      <div className="sh-ticket-stub" aria-hidden="true"><Avatar i={avatar} size={52} /></div>
    </section>
  );
}

export function RivalBanner({ rival, challenge }: { rival: LeagueEntry; challenge: boolean }) {
  return (
    <div className="sh-rival" data-testid="rival">
      <Avatar i={rival.avatar} size={46} crown />
      <div><strong>{challenge ? `אתגר מאת ${rival.name}!` : `השיא שצריך לשבור: ${rival.name}`}</strong><span>{rival.total} נקודות · {rival.stars} כוכבים · {mmss(rival.seconds)}</span></div>
    </div>
  );
}

/** Clapperboard card at the start of a stage. Decoration only: never blocks a tap. */
export function TitleCard({ n, of, emoji, title }: { n: number; of: number; emoji: string; title: string }) {
  const [on, setOn] = useState(true);
  useEffect(() => { sfx.clap(); const t = window.setTimeout(() => setOn(false), 1500); return () => window.clearTimeout(t); }, []);
  if (!on) return null;
  return createPortal(<div className="sh-slate" aria-hidden="true"><div className="sh-slate-in"><div className="sh-slate-arm" /><div className="sh-slate-body"><small>סצנה {n} מתוך {of}</small><b>{emoji} {title}</b></div></div></div>, document.body);
}

export interface Pop { id: number; kind: 'streak' | 'coin' | 'shield' | 'hint'; text: string }
export function PopLayer({ pop }: { pop: Pop | null }) {
  // portal: a screen that is animating in has a transform, which would trap position: fixed inside it
  return createPortal(<div className="sh-pops" role="status" aria-live="polite">{pop ? <div key={pop.id} className={`sh-pop sh-pop-${pop.kind}`}>{pop.kind === 'coin' ? <Coin size={26} /> : null}{pop.text}</div> : null}</div>, document.body);
}

export function StatusStrip({ show, coins }: { show: ShowState; coins: number }) {
  const p = show.powers;
  return (
    <div className="sh-strip" data-testid="show-strip">
      <span className="sh-pill"><Coin size={18} /> <b>{coins}</b></span>
      {show.streak >= 2 ? <span className="sh-pill sh-pill-hot" key={show.streak}>🔥 רצף <b>{show.streak}</b></span> : null}
      {p.hint ? <span className="sh-pill">💡 רמז חינם{p.hint > 1 ? ` ×${p.hint}` : ''}</span> : null}
      {p.shield ? <span className="sh-pill">🛡️ מגן{p.shield > 1 ? ` ×${p.shield}` : ''}</span> : null}
      {p.boost ? <span className="sh-pill">🚀 טורבו{p.boost > 1 ? ` ×${p.boost}` : ''}</span> : null}
    </div>
  );
}

export function StageStars({ info }: { info: StageShow }) {
  useEffect(() => {
    const ts = [0, 1, 2].slice(0, info.stars).map((i) => window.setTimeout(() => { sfx.star(i); buzz(20); }, 350 + i * 330));
    if (info.stars === 3) ts.push(window.setTimeout(() => boom({ particleCount: 70, spread: 80, startVelocity: 34, origin: { y: 0.34 } }), 1100));
    return () => ts.forEach((t) => window.clearTimeout(t));
  }, [info.stars]);
  return (
    <div className="sh-stars" role="img" aria-label={`${info.stars} כוכבים מתוך 3`} data-testid="stage-stars" data-stars={info.stars}>
      {[0, 1, 2].map((i) => <span key={i} className={i < info.stars ? 'on' : ''} style={{ animationDelay: `${0.3 + i * 0.33}s` }}><Star on={i < info.stars} size={i === 1 ? 84 : 64} /></span>)}
    </div>
  );
}
export const starsReason = (i: StageShow): string => (i.stars === 3 ? 'מושלם: בלי טעויות ובלי רמזים בתשלום!' : [i.mistakes ? (i.mistakes === 1 ? 'טעות אחת' : `${i.mistakes} טעויות`) : '', i.hints ? (i.hints === 1 ? 'רמז אחד בתשלום' : `${i.hints} רמזים בתשלום`) : ''].filter(Boolean).join(' ו־'));

/** The duel line: this stage and the running total over the same stages, against one rival. */
export function Duel({ rival, config, results, last }: { rival: LeagueEntry; config: GameConfig; results: StageResult[]; last: StageResult }) {
  const at = (t: StageResult['type']) => rival.scores[config.stageOrder.indexOf(t)] ?? 0;
  const mine = results.reduce((a, r) => a + r.score, 0); const theirs = results.reduce((a, r) => a + at(r.type), 0); const d = mine - theirs;
  return (
    <div className={`sh-duel ${d > 0 ? 'up' : d < 0 ? 'down' : ''}`} data-testid="duel">
      <Avatar i={rival.avatar} size={38} />
      <div><strong>{d > 0 ? `אתם מובילים על ${rival.name} ב־${d}!` : d < 0 ? `היתרון של ${rival.name}: ${-d}. אפשר להשיג!` : `תיקו מול ${rival.name}!`}</strong><span>בשלב הזה: אתם {last.score}, {rival.name} {at(last.type)}</span></div>
    </div>
  );
}

export function BoxPick({ show, stageIndex, picked, onPick }: { show: ShowState; stageIndex: number; picked: number | undefined; onPick: (i: number, p: Power) => void }) {
  const boxes = boxesFor(show.seed, stageIndex);
  return (
    <section className="sh-boxes" aria-label="קופסת הפתעה">
      <h2>{picked === undefined ? 'בחרו קופסת הפתעה' : `קיבלתם: ${POWER_META[boxes[picked]].title}`}</h2>
      <div className="sh-box-row">
        {boxes.map((p, i) => (
          <button key={i} type="button" data-testid={`box-${i}`} disabled={picked !== undefined} aria-label={picked === undefined ? `קופסה ${i + 1}` : POWER_META[p].title}
            className={`sh-box${picked !== undefined ? ' open' : ''}${picked === i ? ' mine' : ''}`} onClick={() => { sfx.box(); buzz(30); onPick(i, p); }}>
            <span className="sh-box-in"><span className="sh-box-front"><GiftBox hue={i} /></span><span className="sh-box-back"><i>{p === 'coins' ? <Coin size={40} /> : POWER_META[p].emoji}</i><b>{POWER_META[p].title}</b></span></span>
          </button>
        ))}
      </div>
      <p aria-live="polite">{picked === undefined ? 'בכל קופסה מחכה משהו אחר לשלבים הבאים' : POWER_META[boxes[picked]].text}</p>
    </section>
  );
}

/* ---------------- league ---------------- */
export function Podium({ league, me }: { league: LeagueEntry[]; me?: string | null }) {
  const order = [1, 0, 2].filter((i) => league[i]);
  return (
    <div className="sh-podium" data-testid="podium">
      {order.map((i) => { const e = league[i]; return (
        <div key={e.id} className={`sh-pod sh-pod-${i + 1}${e.id === me ? ' me' : ''}`}>
          <Avatar i={e.avatar} size={i === 0 ? 68 : 52} crown={i === 0} /><strong>{e.name}</strong><span className="sh-pod-score">{e.total}</span><div className="sh-pod-block">{i + 1}</div>
        </div>); })}
    </div>
  );
}
export function LeagueTable({ league, me, from = 0, onRemove }: { league: LeagueEntry[]; me?: string | null; from?: number; onRemove?: (e: LeagueEntry) => void }) {
  return (
    <ol className="sh-table" start={from + 1}>
      {league.slice(from).map((e, i) => (
        <li key={e.id} className={e.id === me ? 'me' : ''} data-testid="league-row"><span className="sh-place">{from + i + 1}</span><Avatar i={e.avatar} size={34} /><span className="sh-row-name"><strong>{e.name}</strong><small>{e.stars} כוכבים · {mmss(e.seconds)}</small></span><b>{e.total}</b>
          {onRemove ? <button type="button" className="sh-x" aria-label={`הסרת ${e.name} מהטבלה`} onClick={() => onRemove(e)}>✕</button> : null}</li>
      ))}
    </ol>
  );
}

export const canLink = (): boolean => typeof window !== 'undefined' && window.location.protocol !== 'file:';
/** Message with a playable link (or, when opened from a file, just the result code). */
export function challengeMessage(config: GameConfig, gid: string, mine: LeagueEntry, league: LeagueEntry[], celebrant: string): string {
  const code = encodeResult(gid, mine);
  const head = `${AVATARS[mine.avatar]} ${mine.name}: ${mine.total} נקודות ו־${mine.stars} כוכבים בתיבת הבריחה של ${celebrant}. מי יעקוף?`;
  if (!canLink()) return `${head}\nקוד התוצאה להדבקה בטבלת האלופים:\n${code}`;
  const others = rank(league).filter((e) => e.id !== mine.id).slice(0, 5).map((e) => encodeResult(gid, e));
  return `${head}\n${window.location.href.split('#')[0]}#g=${encodeConfig(stripHeavy(config))}&r=${[code, ...others].join('~')}`;
}
export const shareNote = (r: 'shared' | 'copied' | 'failed' | 'cancelled'): string | null => (r === 'copied' ? 'הועתק! הדביקו בוואטסאפ ✓' : r === 'failed' ? 'הדפדפן חסם את ההעתקה. נסו שוב מכפתור השיתוף של הדפדפן.' : null);

export function LeagueScreen({ config, gid, celebrant, league, onAdd, onRemove, onBack, onPlay }: {
  config: GameConfig; gid: string; celebrant: string; league: LeagueEntry[];
  onAdd: (e: LeagueEntry) => boolean; onRemove: (e: LeagueEntry) => void; onBack: () => void; onPlay: () => void;
}) {
  const [code, setCode] = useState(''); const [msg, setMsg] = useState<string | null>(null); const [big, setBig] = useState(false);
  const add = () => {
    const r = decodeResult(gid, code);
    if (!r.ok) { setMsg(r.reason === 'other-game' ? 'זו תוצאה של משחק אחר (או של גרסה ערוכה שלו).' : 'זה לא קוד תוצאה תקין. העתיקו את ההודעה המלאה והדביקו שוב.'); return; }
    if (league.some((e) => e.id === r.entry.id)) { setMsg(`${r.entry.name} כבר בטבלה.`); return; }
    setCode(''); setMsg(onAdd(r.entry) ? `${r.entry.name} בטבלה עם ${r.entry.total} נקודות ✓` : 'נוסף לטבלה, אבל הדפדפן חוסם שמירה: אחרי סגירת הדף זה יימחק.'); sfx.streak();
  };
  const board = (<>
    {league.length ? <Podium league={league} /> : <div className="sh-empty"><Trophy size={92} /><p>הגביע עוד מחכה. מי ראשונים?</p></div>}
    {league.length && config.show?.champion ? <p className="sh-champ">פרס האלופים: <strong>{prizeText(config, 'champion', celebrant)}</strong></p> : null}
  </>);
  const closeBig = () => { setBig(false); if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined); };
  if (big) return (
    <div className="sh-big" onKeyDown={(e) => { if (e.key === 'Escape') closeBig(); }} role="dialog" aria-modal="true" aria-label="טבלת האלופים על מסך גדול" data-testid="big-screen">
      <button type="button" className="sh-big-x" autoFocus onClick={closeBig}>✕ סגירה</button>
      <h1>טבלת האלופים של {celebrant}</h1>
      <div className="sh-big-cols"><div>{board}</div>{league.length > 3 ? <LeagueTable league={league.slice(0, 10)} from={3} /> : null}</div>
    </div>
  );
  return (
    <div className="sh-screen screen-enter" data-testid="league">
      <div className="sh-topbar"><button type="button" className="btn btn-ghost" onClick={onBack}>חזרה</button><MuteButton className="sh-round" /></div>
      <h1 className="sh-h1">טבלת האלופים</h1><p className="sh-sub">תיבת הבריחה של {celebrant}</p>
      {board}
      {league.length ? <LeagueTable league={league} onRemove={onRemove} /> : null}
      <button type="button" className="btn btn-coral btn-big" onClick={onPlay}>▶ שחקנים חדשים, קדימה!</button>
      {league.length ? <button type="button" className="btn btn-ghost btn-big" data-testid="open-big" onClick={() => { setBig(true); void document.documentElement.requestFullscreen?.().catch(() => undefined); }}>📺 תצוגה למסך גדול באירוע</button> : null}
      <section className="card">
        <h2 className="section-title">שיחקו בטלפון אחר?</h2>
        <p className="muted">הדביקו כאן את ההודעה שהחברים שלחו אחרי המשחק, והתוצאה שלהם תיכנס לטבלה.</p>
        <div className="field"><textarea aria-label="הודעה עם קוד תוצאה" data-testid="code-input" dir="ltr" value={code} onChange={(e) => setCode(e.target.value)} placeholder="EM1…" /></div>
        <button type="button" className="btn btn-teal btn-big" data-testid="code-add" disabled={!code.trim()} onClick={add}>הוספה לטבלה</button>
        {msg ? <p className="sh-msg" role="status" data-testid="code-msg">{msg}</p> : null}
        <p className="muted">הטבלה נשמרת במכשיר הזה בלבד ועוברת לאחרים רק דרך קישור האתגר.</p>
      </section>
    </div>
  );
}

/* ---------------- finale ---------------- */
export function Finale({ config, gid, celebrant, tally: t, me, league, opened, onOpened, onLeague, onNext }: {
  config: GameConfig; gid: string; celebrant: string; tally: Tally; me: LeagueEntry; league: LeagueEntry[];
  /** the chest was already opened in this run (back from the league, or after a refresh) */
  opened: boolean; onOpened: () => void; onLeague: () => void; onNext: () => void;
}) {
  const tier = tierFor(t.stars); const prize = prizeText(config, tier, celebrant);
  const [knocks, setKnocks] = useState(opened ? 3 : 0); const [note, setNote] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const open = knocks >= 3; const place = league.findIndex((e) => e.id === me.id) + 1 || league.filter((e) => e.total > me.total).length + 1;
  const prizeRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => { if (!opened) sfx.fanfare(); /* once, on arrival */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const knock = () => {
    if (open) return;
    const n = knocks + 1; setKnocks(n); sfx.knock(n); buzz(n === 3 ? [40, 40, 120] : 40);
    if (n === 3) { onOpened(); sfx.fanfare(); boom({ particleCount: 140, spread: 100, startVelocity: 46, origin: { y: 0.5 } }); window.setTimeout(() => boom({ particleCount: 90, spread: 130, shapes: ['star'], origin: { y: 0.45 } }), 260); }
  };
  const next = tier === 'gold' ? null : tier === 'silver' ? 'gold' : 'silver';
  const cert = async () => {
    setBusy(true);
    try { const r = await shareCertificate({ player: me.name, avatar: me.avatar, celebrant, tier, prize, stars: t.stars, maxStars: t.maxStars, total: me.total, time: mmss(me.seconds), date: new Date(me.at).toLocaleDateString('he-IL'), place }); setNote(r === 'downloaded' ? 'התעודה ירדה למכשיר ✓' : null); }
    catch (e) { console.warn('[EscapeMe] certificate failed', e); setNote('לא הצלחנו ליצור את התעודה בדפדפן הזה.'); }
    setBusy(false);
  };
  const rows: [string, number][] = ([['5 השלבים', t.stagePoints], ['בונוס רצפים', t.streakBonus], ['טורבו', t.boostBonus], [`${t.coins} מטבעות`, t.coinPoints], [t.medals.length === 1 ? 'מדליה אחת' : `${t.medals.length} מדליות`, t.medalPoints]] as [string, number][]).filter(([, v]) => v > 0);
  return (
    <>
      <section className="sh-stage" data-testid="finale">
        <div className="sh-curtain l" aria-hidden="true" /><div className="sh-curtain r" aria-hidden="true" /><div className="sh-beam a" aria-hidden="true" /><div className="sh-beam b" aria-hidden="true" />
        <div className="sh-stage-in">
          <Avatar i={me.avatar} size={76} crown={place === 1} />
          <h2 className="sh-win-name">{me.name}</h2>
          <p className="sh-place-line">{place === 1 ? (league.length > 1 ? 'מקום ראשון בטבלה!' : 'קבעתם את השיא הראשון!') : `מקום ${place} מתוך ${league.length}`}</p>
          <div className="sh-total" data-testid="grand-total" data-total={me.total}><CountUp to={me.total} ms={1800} delay={500} /></div>
          <div className="sh-mini-stars" role="img" aria-label={`${t.stars} כוכבים מתוך ${t.maxStars}`}>{Array.from({ length: t.maxStars }, (_, i) => <Star key={i} on={i < t.stars} size={20} />)}</div>
          <dl className="sh-sum">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        </div>
      </section>

      <section className={`sh-chest tier-${tier}${open ? ' open' : ''}`}>
        <h2>{open ? `הפרס מתוך ${TIER_META[tier].title}` : TIER_META[tier].title}</h2>
        <button type="button" className="sh-chest-btn" data-testid="chest" disabled={open} aria-label="פתיחת תיבת הפרס" onClick={knock}><span key={knocks} className={knocks && !open ? 'sh-knock' : ''}><Chest tier={tier} open={open} /></span></button>
        <div ref={prizeRef} aria-live="polite">
          {open ? <div className="sh-prize" data-testid="prize"><small>שובר פרס · {me.name}</small><strong>{prize}</strong><em>{t.stars} מתוך {t.maxStars} כוכבים</em></div>
            : <p className="sh-chest-hint">{knocks === 0 ? 'הקישו 3 פעמים כדי לפרוץ את המנעול' : knocks === 1 ? 'זה זז! עוד פעמיים' : 'עוד מכה אחת!'}</p>}
        </div>
        {open && next ? <p className="sh-chest-hint">עוד {TIER_META[next].from - t.stars === 1 ? 'כוכב אחד' : `${TIER_META[next].from - t.stars} כוכבים`} והייתה נפתחת {TIER_META[next].title}</p> : null}
        {open ? <button type="button" className="btn btn-mustard btn-big" data-testid="certificate" disabled={busy} onClick={() => { void cert(); }}>{busy ? 'מציירים…' : '🎖️ שמירת התעודה כתמונה'}</button> : null}
      </section>

      <section className="sh-panel">
        <h2>המדליות שלכם <span>{t.medals.length}/{MEDALS.length}</span></h2>
        <ul className="sh-medals">{MEDALS.map((m) => { const on = t.medals.includes(m.id); return <li key={m.id} className={on ? 'on' : ''} data-testid={on ? 'medal-on' : 'medal-off'}><i aria-hidden="true">{on ? m.emoji : '🔒'}</i><strong>{m.title}</strong><small>{m.text}</small></li>; })}</ul>
      </section>

      <section className="sh-panel">
        <h2>טבלת האלופים</h2>
        <Podium league={league} me={me.id} />
        {place > 3 ? <LeagueTable league={league.slice(0, place)} from={place - 1} me={me.id} /> : null}
        {config.show?.champion ? <p className="sh-champ">פרס האלופים: <strong>{prizeText(config, 'champion', celebrant)}</strong></p> : null}
        <button type="button" className="btn btn-coral btn-big" data-testid="challenge" onClick={() => { void shareText(challengeMessage(config, gid, me, league, celebrant)).then((r) => setNote(shareNote(r))); }}>🥊 אתגרו חברים לנצח אתכם</button>
        <button type="button" className="btn btn-teal btn-big" data-testid="next-player" onClick={onNext}>השחקנים הבאים, בבקשה</button>
        <button type="button" className="btn btn-ghost btn-big" onClick={onLeague}>לטבלה המלאה</button>
      </section>
      {note ? <div className="toast pop-in" role="status" data-testid="finale-note">{note}</div> : null}
    </>
  );
}

export function RulesCard() {
  return (
    <ul className="sh-rules">
      <li><Star on size={26} /><span><b>עד 3 כוכבים בשלב.</b> בלי טעויות ובלי רמזים בתשלום: מושלם.</span></li>
      <li><Coin size={26} /><span><b>12 מטבעות מוחבאים בבית.</b> כל אחד שווה {COIN_POINTS} נקודות, ו־3 קונים רמז.</span></li>
      <li><i>🔥</i><span><b>רצף של 5 תשובות נכונות</b> מוסיף 25 נקודות.</span></li>
      <li><i>🎁</i><span><b>אחרי כל שלב קופסת הפתעה:</b> מגן, רמז במתנה, מטבעות או טורבו של {BOOST_POINTS} נקודות.</span></li>
    </ul>
  );
}
