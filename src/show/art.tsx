import { useId } from 'react';
import type { Tier } from './engine';
import { AVATARS } from './engine';

/* Original SVG art of the show layer: struck gold, brass and velvet — one light source, top right. */
const TIER_COLORS: Record<Tier, [string, string, string]> = {
  bronze: ['#F4C295', '#B9713A', '#6E3B18'], silver: ['#FFFFFF', '#AEB9C4', '#5C6874'], gold: ['#FFF0B8', '#E9B23C', '#8A5A10'],
};

export function Star({ on, size = 40 }: { on: boolean; size?: number }) {
  const id = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <defs><linearGradient id={id} x1="0" y1="0" x2=".4" y2="1"><stop offset="0" stopColor="#FFF3C2" /><stop offset=".5" stopColor="#F3BF45" /><stop offset="1" stopColor="#B4730F" /></linearGradient></defs>
      <path d="M24 3.5l6.2 13 14.3 1.9-10.4 10 2.6 14.1L24 35.6l-12.7 6.9 2.6-14.1L3.5 18.4l14.3-1.9z" fill={on ? `url(#${id})` : 'rgba(255,240,205,.07)'} stroke={on ? '#7A4A08' : 'rgba(246,206,107,.38)'} strokeWidth="1.8" strokeLinejoin="round" />
      {on ? <path d="M24 8l4.6 9.7 5.6.8L24 24z" fill="#fff" opacity=".45" /> : null}
    </svg>
  );
}

export function Coin({ size = 22 }: { size?: number }) {
  const id = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="sh-coin">
      <defs><linearGradient id={id} x1=".8" y1="0" x2=".2" y2="1"><stop offset="0" stopColor="#FFF0B8" /><stop offset=".55" stopColor="#EDB73F" /><stop offset="1" stopColor="#A86A0E" /></linearGradient></defs>
      <circle cx="16" cy="16" r="14.4" fill={`url(#${id})`} stroke="#7A4A08" strokeWidth="1.4" />
      <circle cx="16" cy="16" r="10.6" fill="none" stroke="#8F5A0C" strokeWidth="1.1" strokeDasharray="1.6 1.9" />
      <path d="M16 8.6l2.2 4.8 5.2.6-3.9 3.6 1.1 5.1L16 20.1l-4.6 2.6 1.1-5.1L8.6 14l5.2-.6z" fill="#9A6210" />
    </svg>
  );
}

export function Chest({ tier, open }: { tier: Tier; open: boolean }) {
  const [hi, mid, lo] = TIER_COLORS[tier]; const id = useId();
  return (
    <svg viewBox="0 0 240 200" className={`sh-chest-svg${open ? ' open' : ''}`} aria-hidden="true">
      <defs>
        <linearGradient id={`${id}w`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#A8683A" /><stop offset="1" stopColor="#4E2A12" /></linearGradient>
        <linearGradient id={`${id}m`} x1="1" y1="0" x2="0" y2="1"><stop offset="0" stopColor={hi} /><stop offset=".5" stopColor={mid} /><stop offset="1" stopColor={lo} /></linearGradient>
        <radialGradient id={`${id}g`} cx=".5" cy=".9" r=".8"><stop offset="0" stopColor="#FFF6CF" /><stop offset=".5" stopColor="#FFD468" stopOpacity=".75" /><stop offset="1" stopColor="#FFB52E" stopOpacity="0" /></radialGradient>
      </defs>
      <ellipse cx="120" cy="187" rx="96" ry="10" fill="#000" opacity=".4" />
      <g className="sh-chest-light"><path d="M52 98L8 0h224l-44 98z" fill={`url(#${id}g)`} /></g>
      <rect x="38" y="84" width="164" height="22" fill="#1E0E05" />
      <g className="sh-chest-loot">
        {[62, 84, 106, 128, 150, 172].map((x, i) => <circle key={x} cx={x + 3} cy={95 - (i % 2) * 7} r="12" fill="#F0BC48" stroke="#8F5A0C" strokeWidth="2" />)}
      </g>
      <g className="sh-chest-lid">
        <path d="M32 98V74c0-30 22-46 50-46h76c28 0 50 16 50 46v24z" fill={`url(#${id}w)`} stroke="#2A1307" strokeWidth="3" />
        <path d="M36 68h168M40 50h160" stroke="#2A1307" strokeWidth="1.6" opacity=".5" />
        <path d="M62 98V70c0-22 6-36 16-41h16c-10 6-15 20-15 41v28zM178 98V70c0-22-6-36-16-41h-16c10 6 15 20 15 41v28z" fill={`url(#${id}m)`} stroke={lo} strokeWidth="1.5" />
        <rect x="30" y="88" width="180" height="12" rx="3" fill={`url(#${id}m)`} stroke={lo} strokeWidth="1.5" />
      </g>
      <path d="M34 102h172v66c0 9-6 15-15 15H49c-9 0-15-6-15-15z" fill={`url(#${id}w)`} stroke="#2A1307" strokeWidth="3" />
      <path d="M38 128h164M38 154h164" stroke="#2A1307" strokeWidth="1.6" opacity=".5" />
      <path d="M62 102h17v81H62zM161 102h17v81h-17z" fill={`url(#${id}m)`} stroke={lo} strokeWidth="1.5" />
      <rect x="32" y="102" width="176" height="11" fill={`url(#${id}m)`} stroke={lo} strokeWidth="1.5" />
      <g className="sh-chest-lock"><rect x="101" y="88" width="38" height="44" rx="8" fill={`url(#${id}m)`} stroke={lo} strokeWidth="2" /><circle cx="120" cy="105" r="6" fill="#2A1307" /><path d="M117 108h6l3 14h-12z" fill="#2A1307" /></g>
    </svg>
  );
}

/** Closed surprise box: velvet cube with a brass ribbon and a question mark. */
export function GiftBox({ hue }: { hue: number }) {
  const [a, b] = [['#C2354F', '#6E1025'], ['#1F8A8C', '#0B4145'], ['#7C4D8C', '#3C1F48']][hue % 3];
  return (
    <svg viewBox="0 0 90 90" aria-hidden="true">
      <path d="M12 38h66v40a6 6 0 0 1-6 6H18a6 6 0 0 1-6-6z" fill={b} /><path d="M45 38h33v40a6 6 0 0 1-6 6H45z" fill={a} opacity=".55" />
      <rect x="7" y="24" width="76" height="17" rx="4" fill={a} />
      <path d="M38 24h14v60H38z" fill="#EDB73F" /><path d="M46 24h6v60h-6z" fill="#FFF0B8" opacity=".5" />
      <path d="M45 24C34 24 22 18 26 10c4-7 16-1 19 14 3-15 15-21 19-14 4 8-8 14-19 14z" fill="none" stroke="#F3C65B" strokeWidth="5" strokeLinejoin="round" />
    </svg>
  );
}

export function Trophy({ size = 80 }: { size?: number }) {
  const id = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 96 96" aria-hidden="true">
      <defs><linearGradient id={id} x1=".9" y1="0" x2=".1" y2="1"><stop offset="0" stopColor="#FFF3C2" /><stop offset=".5" stopColor="#EDB73F" /><stop offset="1" stopColor="#95590A" /></linearGradient></defs>
      <path d="M25 18H10c0 18 6 28 20 30M71 18h15c0 18-6 28-20 30" fill="none" stroke={`url(#${id})`} strokeWidth="6" strokeLinecap="round" />
      <path d="M24 8h48v22c0 18-9 30-24 30S24 48 24 30z" fill={`url(#${id})`} stroke="#7A4A08" strokeWidth="2" />
      <path d="M43 59h10v13H43z" fill="#B4730F" /><path d="M32 71h32l4 9H28z" fill={`url(#${id})`} stroke="#7A4A08" strokeWidth="1.5" /><rect x="24" y="80" width="48" height="9" rx="2" fill="#4E2A12" />
      <path d="M48 17l3.6 7.6 8.4 1-6.2 5.8 1.7 8.3L48 35.600l-7.500 4.100 1.700-8.300-6.200-5.800 8.400-1z" fill="#8F5A0C" />
      <path d="M59 12h7v18c0 9-3 17-8 22 2-7 2-14 2-22z" fill="#fff" opacity=".4" />
    </svg>
  );
}

export function Avatar({ i, size = 44, crown = false }: { i: number; size?: number; crown?: boolean }) {
  return <span className={`sh-ava sh-ava-${i % 4}`} style={{ width: size, height: size, fontSize: size * 0.56 }} aria-hidden="true">{AVATARS[i] ?? AVATARS[0]}{crown ? <b>👑</b> : null}</span>;
}
