import type { ReactNode } from 'react';
import type { StageType } from '../../types';

/**
 * One small inline-SVG vignette per mini-game (v11). Each game also gets a colour
 * identity (`tone-<type>` in creator.css sets --g1 / --g2) that follows it through
 * the wizard: picker row, order tray, house map pins, content list, finish recap.
 * Shapes use three paint classes only: .a-c cream, .a-t the game's tone, .a-d dark tint.
 */
const heart = (cx: number, cy: number, s = 1) =>
  `M${cx} ${cy + 5 * s}C${cx - 10 * s} ${cy - 2 * s} ${cx - 5 * s} ${cy - 9 * s} ${cx} ${cy - 4 * s}C${cx + 5 * s} ${cy - 9 * s} ${cx + 10 * s} ${cy - 2 * s} ${cx} ${cy + 5 * s}Z`;
const star = (cx: number, cy: number, r: number) =>
  `M${cx} ${cy - r}L${cx + r * 0.29} ${cy - r * 0.29}L${cx + r} ${cy}L${cx + r * 0.29} ${cy + r * 0.29}L${cx} ${cy + r}L${cx - r * 0.29} ${cy + r * 0.29}L${cx - r} ${cy}L${cx - r * 0.29} ${cy - r * 0.29}Z`;

const ART: Record<StageType, ReactNode> = {
  /* three growing milestones on a winding road */
  'life-order': (
    <>
      <path className="a-sc" d="M12 49C26 49 20 32 32 32S40 17 50 17" strokeWidth="3" strokeDasharray="0.5 6.5" opacity=".85" />
      <circle className="a-c" cx="12" cy="49" r="6.5" />
      <circle className="a-c" cx="31" cy="32" r="8" />
      <circle className="a-c" cx="50" cy="17" r="9.5" />
      <text className="a-t" x="12" y="52" fontSize="9" fontWeight="900" textAnchor="middle">1</text>
      <text className="a-t" x="31" y="35.8" fontSize="11" fontWeight="900" textAnchor="middle">2</text>
      <text className="a-t" x="50" y="21.4" fontSize="13" fontWeight="900" textAnchor="middle">3</text>
    </>
  ),
  /* a hand mirror showing a flipped letter */
  'mirror-text': (
    <>
      <rect className="a-c" x="28.5" y="43" width="7" height="16" rx="3.5" />
      <ellipse className="a-c" cx="32" cy="25" rx="18" ry="20" />
      <ellipse className="a-t" cx="32" cy="25" rx="13.5" ry="15.5" />
      <text className="a-c" x="32" y="33" fontSize="23" fontWeight="900" textAnchor="middle" transform="translate(64 0) scale(-1 1)">ב</text>
      <path className="a-sc" d="M22.5 19q2.5-6 8-7.5" strokeWidth="2.2" opacity=".7" />
    </>
  ),
  /* a photo in four pieces, the last one about to click in */
  'photo-puzzle': (
    <>
      <rect className="a-c" x="9" y="11" width="20" height="20" rx="4.5" />
      <circle className="a-c" cx="30.5" cy="21" r="4.6" />
      <rect className="a-c" x="32" y="11" width="20" height="20" rx="4.5" opacity=".72" />
      <rect className="a-c" x="9" y="34" width="20" height="20" rx="4.5" opacity=".72" />
      <circle className="a-c" cx="19" cy="32.5" r="4.6" />
      <g transform="rotate(13 46 48)">
        <rect className="a-c" x="35" y="37" width="20" height="20" rx="4.5" />
        <path className="a-t" d={heart(45, 47, 0.62)} />
      </g>
      <circle className="a-t" cx="15.5" cy="17.5" r="2.6" />
    </>
  ),
  /* bullseye with an arrow in the middle */
  'target-shooting': (
    <>
      <circle className="a-c" cx="29" cy="35" r="23" />
      <circle className="a-t" cx="29" cy="35" r="16.5" />
      <circle className="a-c" cx="29" cy="35" r="10" />
      <circle className="a-t" cx="29" cy="35" r="4" />
      <path className="a-sd" d="M29 35L52 12" strokeWidth="3.4" />
      <path className="a-d" d="M46 8h10v10l-4-2-4 4-4-4 4-4z" />
    </>
  ),
  /* a tree whose crown holds the family faces */
  'family-tree': (
    <>
      <path className="a-c" d="M27.5 40h9l2.5 17h-14z" opacity=".85" />
      <circle className="a-c" cx="32" cy="20" r="14" />
      <circle className="a-c" cx="18.5" cy="31" r="11.5" />
      <circle className="a-c" cx="45.5" cy="31" r="11.5" />
      <path className="a-st" d="M32 19.5L19.5 31M32 19.5L44.5 31" strokeWidth="2.2" />
      <circle className="a-t" cx="32" cy="18.5" r="5.2" />
      <circle className="a-t" cx="19.5" cy="31.5" r="4.4" />
      <circle className="a-t" cx="44.5" cy="31.5" r="4.4" />
    </>
  ),
  /* calendar page with one starred day */
  'events-calendar': (
    <>
      <rect className="a-c" x="10" y="13" width="44" height="42" rx="7" />
      <path className="a-d" d="M10 20a7 7 0 0 1 7-7h30a7 7 0 0 1 7 7v6H10z" />
      <path className="a-sc" d="M21 8v10M43 8v10" strokeWidth="4" />
      <circle className="a-d" cx="20" cy="34" r="2.6" opacity=".55" />
      <circle className="a-d" cx="32" cy="34" r="2.6" opacity=".55" />
      <circle className="a-d" cx="44" cy="34" r="2.6" opacity=".55" />
      <circle className="a-d" cx="20" cy="45.5" r="2.6" opacity=".55" />
      <circle className="a-d" cx="44" cy="45.5" r="2.6" opacity=".55" />
      <path className="a-t" d={star(32, 45.5, 7.5)} />
    </>
  ),
  /* a runner mid-stride */
  'hobbies-runner': (
    <>
      <path className="a-sc" d="M6 26h9M4 36h8M8 46h7" strokeWidth="3" opacity=".65" />
      <circle className="a-c" cx="41" cy="12" r="6" />
      <path className="a-sc" d="M38 22L31 37M38 23L48 30L55 25M37 23L27 22L21 29M31 37L41 43L38 56M31 37L23 46L12 45" strokeWidth="5.6" />
    </>
  ),
  /* a torch whose beam reveals something in the dark */
  'flashlight-objects': (
    <>
      <path className="a-beam" d="M27 37L50 6L62 30Z" />
      <g transform="rotate(-38 20 46)">
        <rect className="a-c" x="5" y="41" width="20" height="10" rx="3.5" />
        <path className="a-c" d="M25 40.5l8-4v19l-8-4z" />
        <rect className="a-t" x="11" y="44" width="7" height="4" rx="2" />
      </g>
      <path className="a-c" d={star(47, 21, 7.5)} />
      <circle className="a-c" cx="14" cy="14" r="1.6" opacity=".7" />
      <circle className="a-c" cx="27" cy="9" r="1.2" opacity=".5" />
    </>
  ),
  /* a letter with a heart */
  'inspiration-message': (
    <>
      <rect className="a-c" x="8" y="20" width="48" height="34" rx="6.5" />
      <path className="a-st" d="M11 24.5L32 40L53 24.5" strokeWidth="3.2" />
      <path className="a-c" d={heart(46, 12, 1.05)} />
      <path className="a-sc" d="M14 9q4 3 0 7M20 6q7 6 0 13" strokeWidth="2.4" opacity=".75" />
    </>
  ),
  /* compass */
  'compass-facts': (
    <>
      <circle className="a-c" cx="32" cy="32" r="24" />
      <circle className="a-t" cx="32" cy="32" r="18.5" />
      <path className="a-sc" d="M32 15.5v4M32 44.5v4M15.5 32h4M44.5 32h4" strokeWidth="2.2" opacity=".8" />
      <g transform="rotate(38 32 32)">
        <path className="a-c" d="M32 16.5L37 32H27z" />
        <path className="a-d" d="M32 47.5L27 32h10z" />
      </g>
      <circle className="a-t" cx="32" cy="32" r="2.4" />
    </>
  ),
  /* a cut gem */
  'values-card': (
    <>
      <path className="a-c" d="M11 25L22 11h20l11 14L32 55z" />
      <path className="a-st" d="M11 25h42M22 11l6 14l4 30M42 11l-6 14l-4 30M32 11v14" strokeWidth="2" opacity=".9" />
      <path className="a-c" d={star(53, 10, 5.5)} opacity=".9" />
      <path className="a-c" d={star(9, 44, 3.5)} opacity=".65" />
    </>
  ),
};

/** The coloured tile with the game's vignette. `art-<type>` is kept for the existing tests. */
export function StageArt({ type, className = '' }: { type: StageType; className?: string }) {
  return (
    <span className={`gallery-art art-${type} tone-${type} ${className}`.trim()} aria-hidden="true">
      <svg viewBox="0 0 64 64" focusable="false">{ART[type]}</svg>
    </span>
  );
}
