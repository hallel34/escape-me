import type { RoomKey } from './rooms';

/**
 * The four rooms, drawn as layered vector scenes (400 x 520): one light source, deep silhouettes, brass details.
 * `lit[i]` = object i is solved, `open` = the exit is open. The clue for the final code is part of each picture.
 */
interface SceneProps { lit: boolean[]; open: boolean }
const rnd = (n: number) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };
const Glow = ({ id, c, o = 0.9 }: { id: string; c: string; o?: number }) => <radialGradient id={id}><stop offset="0" stopColor={c} stopOpacity={o} /><stop offset=".45" stopColor={c} stopOpacity={o * 0.3} /><stop offset="1" stopColor={c} stopOpacity="0" /></radialGradient>;
const Lin = ({ id, a, b, m }: { id: string; a: string; b: string; m?: string }) => <linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={a} />{m ? <stop offset=".5" stopColor={m} /> : null}<stop offset="1" stopColor={b} /></linearGradient>;
const Dust = ({ n, seed, y0, y1, c }: { n: number; seed: number; y0: number; y1: number; c: string }) => <g className="sc-dust" fill={c}>{Array.from({ length: n }, (_, i) => <circle key={i} cx={rnd(i + seed) * 400} cy={y0 + rnd(i * 3 + seed) * (y1 - y0)} r={0.6 + rnd(i * 7 + seed) * 1.1} opacity={0.15 + rnd(i * 5 + seed) * 0.5} style={{ animationDelay: `${-rnd(i) * 9}s` }} />)}</g>;

/* ---------------- 1. library ---------------- */
const SPINES = ['#5B2A2E', '#2F4A45', '#6B4A22', '#3A3558', '#7A5A2C', '#40251F', '#24413F', '#68353A', '#8A6B38', '#2C2C46'];
function Books({ x, y, w, seed, h = 34 }: { x: number; y: number; w: number; seed: number; h?: number }) {
  const out: React.ReactNode[] = []; let cx = x; let i = 0;
  while (cx < x + w - 5) {
    const bw = 4.5 + rnd(seed + i) * 6; const bh = h * (0.68 + rnd(seed * 2 + i) * 0.3); if (cx + bw > x + w) break;
    if (rnd(seed * 3 + i) < 0.07) { cx += bw * 1.6; i++; continue; }
    out.push(<g key={i}><rect x={cx} y={y - bh} width={bw - 0.7} height={bh} rx=".8" fill={SPINES[Math.floor(rnd(seed * 5 + i) * SPINES.length)]} />{rnd(seed * 7 + i) > 0.45 ? <path d={`M${cx + 0.6} ${y - bh + 5}h${bw - 2}M${cx + 0.6} ${y - 6}h${bw - 2}`} stroke="#D7AE62" strokeWidth=".9" opacity=".7" /> : null}</g>); cx += bw; i++;
  }
  return <>{out}</>;
}
function Library({ lit, open }: SceneProps) {
  const shelf = (x: number, w: number, rows: number[], seed: number) => <g><rect x={x} y="40" width={w} height="312" fill="#1B110D" /><rect x={x} y="40" width={w} height="312" fill="none" stroke="#4A2E1C" strokeWidth="5" />{rows.map((y, k) => <g key={y}><Books x={x + 5} y={y} w={w - 10} seed={seed + k * 13} /><rect x={x + 2} y={y} width={w - 4} height="4.5" fill="#5C3A22" /><rect x={x + 2} y={y + 4.5} width={w - 4} height="3" fill="#000" opacity=".45" /></g>)}</g>;
  return (
    <>
      <defs><Lin id="lb-w" a="#241a26" b="#2B1C17" /><Lin id="lb-f" a="#3B2417" b="#120B0A" /><Glow id="lb-g" c="#9BE5B0" /><Glow id="lb-a" c="#FFC76B" /><Lin id="lb-d" a="#6B4326" b="#2E1A10" /><radialGradient id="lb-gl" cx=".35" cy=".3"><stop offset="0" stopColor="#7FB6B0" /><stop offset=".6" stopColor="#2D6266" /><stop offset="1" stopColor="#0F2A30" /></radialGradient></defs>
      <rect width="400" height="520" fill="url(#lb-w)" />
      {shelf(8, 138, [112, 158, 204, 250, 296, 342], 3)}{shelf(254, 138, [92, 138, 222, 268, 314, 346], 71)}
      <path d="M0 26h400v16H0z" fill="#4A2E1C" /><path d="M0 40h400v5H0z" fill="#000" opacity=".4" />
      {/* arched door */}
      <path d="M146 352V150a54 56 0 01108 0v202z" fill="#0F0A0C" /><path d="M154 352V152a46 48 0 0192 0v200z" fill={open ? '#FFE3A3' : 'url(#lb-d)'} />
      {open ? <path d="M154 352V152a46 48 0 0118-37v252z" fill="#3A2216" /> : <g fill="none" stroke="#20120B" strokeWidth="2.5"><path d="M200 106v246M154 236h92" /><path d="M164 226V156a36 38 0 0130-37v107zM236 226V156a36 38 0 00-30-37v107zM164 246h30v94h-30zM206 246h30v94h-30z" /><circle cx="209" cy="238" r="4" fill="#E0AE57" stroke="none" /></g>}
      <path d="M188 96h24l5 17h-34z" fill="#D7AE62" opacity=".8" />
      {open ? <ellipse cx="200" cy="230" rx="150" ry="190" fill="url(#lb-a)" /> : null}
      {/* floor and carpet */}
      <path d="M0 352h400v168H0z" fill="url(#lb-f)" />{[0, 1, 2, 3, 4, 5, 6].map((i) => <path key={i} d={`M${200 + (i - 3) * 38} 352L${200 + (i - 3) * 150} 520`} stroke="#000" opacity=".28" />)}
      <path d="M152 352h96l70 168H82z" fill="#4A1722" /><path d="M160 352h80l58 168H102z" fill="none" stroke="#D7AE62" strokeWidth="1.6" opacity=".55" />
      {/* owl on a high bracket */}
      <path d="M64 112h74l-8 9H72z" fill="#7A5230" /><g><path d="M100 48c-19 0-25 15-25 33 0 17 9 31 25 31s25-14 25-31c0-18-6-33-25-33z" fill="#6E5136" /><path d="M80 52l-3-15 16 10zM120 52l3-15-16 10z" fill="#6E5136" /><path d="M100 76c-9 0-15 8-15 18s6 17 15 17 15-7 15-17-6-18-15-18z" fill="#C9A678" /><path d="M90 88q5 4 10 0 5 4 10 0M92 97q4 4 8 0 4 4 8 0" fill="none" stroke="#6E5136" strokeWidth="1.8" /><circle cx="90" cy="66" r="10.5" fill="#F1DDB4" /><circle cx="110" cy="66" r="10.5" fill="#F1DDB4" /><circle cx="90" cy="66" r="5.5" fill={lit[0] ? '#F6B73C' : '#1a100c'} /><circle cx="110" cy="66" r="5.5" fill={lit[0] ? '#F6B73C' : '#1a100c'} /><path d="M100 70l5 6-5 7-5-7z" fill="#E0AE57" /></g>
      {/* globe */}
      <g><path d="M276 214h64l-6 8h-52z" fill="#7A5230" /><path d="M308 202v12M292 214h32" stroke="#D7AE62" strokeWidth="5" /><path d="M283 156a34 34 0 1036 50" fill="none" stroke="#D7AE62" strokeWidth="4" /><circle cx="308" cy="174" r="28" fill="url(#lb-gl)" /><path d="M296 154c9-3 14 1 12 8s-12 5-13 12-9-2-8-8 4-10 9-12zM318 172c8-2 13 3 11 9s-7 11-11 8-6-15 0-17z" fill="#C9A86A" opacity=".85" /></g>
      {/* desk with the green lamp */}
      <path d="M22 326h196v10H22z" fill="#7B4B2A" /><path d="M22 336h196v5H22z" fill="#000" opacity=".4" /><path d="M32 341h176v66H32z" fill="#4A2C1A" /><path d="M42 350h48v22H42zM42 378h48v22H42zM150 350h48v22h-48zM150 378h48v22h-48z" fill="#5C3822" stroke="#2E1A10" /><path d="M62 361h8M62 389h8M170 361h8M170 389h8" stroke="#D7AE62" strokeWidth="3" strokeLinecap="round" />
      <ellipse cx="128" cy="316" rx="128" ry="80" fill="url(#lb-g)" opacity={lit[2] ? 0.75 : 0.42} />
      <path d="M128 322v-34" stroke="#D7AE62" strokeWidth="4.5" /><path d="M110 326q18-9 36 0z" fill="#D7AE62" /><path d="M88 290c4-19 20-27 40-27s36 8 40 27z" fill="#1F7A4F" /><path d="M94 283c6-11 18-16 34-16" fill="none" stroke="#8FE0B0" strokeWidth="2.5" opacity=".7" /><path d="M88 290h80l-3 4H91z" fill="#CFF7DB" />
      <path d="M176 326l3-15h30l-4 15z" fill="#EADBB8" /><path d="M183 316h18M182 320h16" stroke="#8d7a55" /><path d="M36 326v-9h38v9zM40 317v-8h30v8z" fill="#7A2E36" /><path d="M36 322h38M40 313h30" stroke="#E7D3A5" strokeWidth="1.5" />
      {/* chest on the floor */}
      <ellipse cx="304" cy="466" rx="72" ry="10" fill="#000" opacity=".5" /><path d="M248 420h112v44H248z" fill="#6B4023" /><path d={lit[3] ? 'M248 402c0-30 14-40 26-40h60c14 0 26 10 26 40z' : 'M248 420c0-28 14-34 26-34h60c14 0 26 6 26 34z'} fill="#83502C" />{lit[3] ? <path d="M250 404h108v16H250z" fill="#FFDf94" /> : null}<path d="M264 386v78M344 386v78M248 420h112M248 464h112" stroke="#D7AE62" strokeWidth="5" fill="none" /><rect x="294" y="412" width="20" height="22" rx="3" fill="#E0AE57" /><circle cx="304" cy="421" r="3" fill="#2a1a08" /><path d="M304 422v6" stroke="#2a1a08" strokeWidth="2" />
      <Dust n={26} seed={9} y0={80} y1={380} c="#FFE9BE" />
    </>
  );
}

/* ---------------- 2. cinema ---------------- */
function Bulbs({ x, y, n }: { x: number; y: number; n: number }) { return <g>{Array.from({ length: n }, (_, i) => <g key={i}><circle cx={x + i * 13} cy={y} r="9" fill="url(#cn-b)" /><circle cx={x + i * 13} cy={y} r="3.6" fill="#FFF0C2" /></g>)}</g>; }
function Cinema({ lit, open }: SceneProps) {
  const seat = (x: number, y: number, s: number, k: string) => <g key={k} transform={`translate(${x} ${y}) scale(${s})`}><path d="M-20 40V4c0-12 8-16 20-16S20-8 20 4v36z" fill="#4C101B" /><path d="M-20 40V4c0-12 8-16 20-16" fill="none" stroke="#8E2A3B" strokeWidth="2" /><path d="M-26 20h7v24h-7zM19 20h7v24h-7z" fill="#1A0B10" /></g>;
  return (
    <>
      <defs><Lin id="cn-w" a="#1A0E18" b="#2A1019" /><Glow id="cn-b" c="#FFC861" /><Glow id="cn-s" c="#E9F2FF" o={0.75} /><Lin id="cn-c" a="#8E1D31" b="#3E0A16" m="#6A1424" /><linearGradient id="cn-beam" x1="0" x2="1"><stop offset="0" stopColor="#DDEBFF" stopOpacity=".5" /><stop offset="1" stopColor="#DDEBFF" stopOpacity=".06" /></linearGradient></defs>
      <rect width="400" height="520" fill="url(#cn-w)" />
      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <path key={i} d={`M${i * 57} 0v400`} stroke="#000" opacity=".22" strokeWidth="14" />)}
      {/* screen */}
      <ellipse cx="208" cy="200" rx="190" ry="150" fill="url(#cn-s)" opacity={open ? 0.9 : 0.5} />
      <path d="M126 120h164v156H126z" fill="#0C0709" /><path d="M136 132h144v130H136z" fill={open ? '#FFF1CF' : '#C9D3DA'} />
      {open ? <g><path d="M184 262V178h48v84z" fill="#3A2216" /><path d="M232 262V178l-34 9v84z" fill="#6B4326" /><circle cx="203" cy="226" r="3" fill="#E0AE57" /></g>
        : <g fill="none" stroke="#33404A" strokeWidth="1.8"><circle cx="208" cy="197" r="48" /><circle cx="208" cy="197" r="40" /><path d="M136 197h144M208 132v130" /><path d="M208 197V149a48 48 0 0146 34z" fill="#33404A" opacity=".25" stroke="none" /><text x="208" y="216" textAnchor="middle" fontSize="54" fontWeight="800" fill="#1C262E" stroke="none">{lit.filter((x) => !x).length || '★'}</text></g>}
      <path d="M100 96c14 60 14 130-4 196h38c-4-70-2-130 6-186zM316 96c-14 60-14 130 4 196h-38c4-70 2-130-6-186z" fill="url(#cn-c)" /><path d="M92 92h232c-8 24-22 30-39 30-14 0-22-8-38-8s-24 10-39 10-24-10-39-10-24 8-38 8c-17 0-31-6-39-30z" fill="url(#cn-c)" /><path d="M92 90h232v7H92z" fill="#D7AE62" />
      <path d="M86 290h244l16 14H70z" fill="#5C3822" /><path d="M70 304h276v9H70z" fill="#2E1A10" />
      {/* projector on its shelf, throwing the beam */}
      <path d="M112 84L280 132v130L112 92z" fill="url(#cn-beam)" opacity={lit[0] ? 1 : 0.25} />
      <path d="M34 112h104l-8 10H42z" fill="#5C3822" /><g><path d="M54 84h48v26H54z" fill="#39343F" /><path d="M102 88l16-5v22l-16-5z" fill="#4C4654" /><circle cx="117" cy="94" r="6" fill={lit[0] ? '#FFFBE8' : '#8794A0'} /><g className={lit[0] ? 'sc-reel' : ''} style={{ transformOrigin: '62px 66px' }}><circle cx="62" cy="66" r="18" fill="#565063" stroke="#D7AE62" strokeWidth="2.5" />{[0, 72, 144, 216, 288].map((a) => <circle key={a} cx={62 + 10 * Math.cos((a * Math.PI) / 180)} cy={66 + 10 * Math.sin((a * Math.PI) / 180)} r="4.2" fill="#15101a" />)}</g><g className={lit[0] ? 'sc-reel' : ''} style={{ transformOrigin: '98px 60px' }}><circle cx="98" cy="60" r="21" fill="#565063" stroke="#D7AE62" strokeWidth="2.5" />{[20, 92, 164, 236, 308].map((a) => <circle key={a} cx={98 + 12 * Math.cos((a * Math.PI) / 180)} cy={60 + 12 * Math.sin((a * Math.PI) / 180)} r="5" fill="#15101a" />)}</g></g><Bulbs x={78} y={130} n={2} />
      {/* poster */}
      <path d="M290 152h84v124h-84z" fill="#B98436" /><path d="M296 158h72v112h-72z" fill="#16344A" /><circle cx="332" cy="198" r="24" fill="#F3D9A0" /><path d="M296 270v-34l18-16 14 14 16-22 24 26v32z" fill="#0B1B27" /><path d="M332 188c6 0 9 5 9 10l5 32h-28l5-32c0-5 3-10 9-10z" fill="#0B1B27" /><path d="M306 256h52M314 263h36" stroke="#F3D9A0" strokeWidth="3" /><Bulbs x={313} y={288} n={4} />
      {/* organ */}
      <g><ellipse cx="68" cy="390" rx="70" ry="9" fill="#000" opacity=".5" />{[0, 1, 2, 3, 4, 5, 6].map((i) => { const h = 44 + Math.abs(3 - i) * -8 + 22; return <g key={i}><path d={`M${23 + i * 13} 344v-${h}a5 5 0 0110 0v${h}z`} fill="#D7AE62" /><path d={`M${25.5 + i * 13} ${338}h5`} stroke="#5a3a12" strokeWidth="3" /></g>; })}<path d="M14 340h108v18H14z" fill="#6B3E22" /><path d="M20 358h96v32H20z" fill="#43261A" /><path d="M10 354h116v9H10z" fill="#F5EBDA" /><path d="M20 354v9M30 354v9M40 354v9M50 354v9M60 354v9M70 354v9M80 354v9M90 354v9M100 354v9M110 354v9" stroke="#33231A" /><path d="M24 354v5M34 354v5M54 354v5M64 354v5M74 354v5M94 354v5M104 354v5" stroke="#1a100c" strokeWidth="4" /></g><Bulbs x={68} y={262} n={1} />
      <path d="M0 400h400v120H0z" fill="#12090D" />
      {seat(30, 442, 1.150, 'a')}{seat(92, 442, 1.150, 'b')}{seat(154, 442, 1.150, 'c')}{seat(216, 442, 1.150, 'd')}{seat(4, 484, 1.350, 'e')}{seat(76, 484, 1.350, 'f')}{seat(148, 484, 1.350, 'g')}{seat(220, 484, 1.350, 'h')}
      {/* reels */}
      <ellipse cx="318" cy="474" rx="66" ry="9" fill="#000" opacity=".6" />{[[318, 464, 50], [312, 450, 46], [322, 436, 42]].map(([x, y, w], i) => <g key={i}><ellipse cx={x} cy={y} rx={w} ry="11" fill="#6A6474" /><path d={`M${x - w} ${y}v7a${w} 11 0 00${2 * w} 0v-7`} fill="#37313F" /></g>)}<ellipse cx="322" cy="436" rx="42" ry="11" fill="#8B8496" /><ellipse cx="322" cy="436" rx="9" ry="3" fill="#15101a" />{[-22, 22].map((d) => <ellipse key={d} cx={322 + d} cy="436" rx="9" ry="4" fill="#15101a" />)}<path d="M366 448c14 10-6 24 14 34" fill="none" stroke="#2A2330" strokeWidth="8" /><Bulbs x={299} y={412} n={3} />
      <Dust n={34} seed={4} y0={70} y1={280} c="#EAF2FF" />
    </>
  );
}

/* ---------------- 3. laboratory ---------------- */
/** test tube next to each object: how full it is = the reading order */
function Tube({ x, y, k, c }: { x: number; y: number; k: number; c: string }) { const h = 46; const f = h * k; return <g><path d={`M${x - 11} ${y + h + 9}h22v5h-22z`} fill="#58636B" /><path d={`M${x - 7} ${y}v${h}a7 7 0 0014 0v-${h}z`} fill="#0C1A20" stroke="#BFE2E6" strokeWidth="1.8" /><path d={`M${x - 5.5} ${y + h - f + 2}v${f - 2}a5.5 5.5 0 0011 0v-${f - 2}z`} fill={c} /><path d={`M${x - 9} ${y}h18`} stroke="#BFE2E6" strokeWidth="2.5" strokeLinecap="round" /></g>; }
function Lab({ lit, open }: SceneProps) {
  const T = '#6FF0D0';
  return (
    <>
      <defs><Lin id="lx-w" a="#101E25" b="#1A2B31" /><Lin id="lx-f" a="#22343A" b="#0A1114" /><Glow id="lx-g" c={T} o={0.55} /><Glow id="lx-a" c="#FFC76B" /><Lin id="lx-d" a="#6F7F86" b="#2B383E" /><Lin id="lx-z" a="#C7D2D3" b="#6E7E82" /></defs>
      <rect width="400" height="520" fill="url(#lx-w)" />
      {[0, 1, 2, 3, 4].map((r) => [0, 1, 2, 3, 4, 5].map((c) => <rect key={`${r}${c}`} x={c * 68 - 5} y={r * 72 + 4} width="64" height="68" rx="3" fill="none" stroke="#2C444C" strokeWidth="1.5" />))}
      <path d="M0 14h400M0 26h260v30" fill="none" stroke="#51666D" strokeWidth="7" /><path d="M0 14h400" stroke="#8EA5AB" strokeWidth="1.5" /><path d="M140 40h120l12 10H128z" fill="#9DB1B5" /><path d="M136 50h128L320 352H80z" fill="url(#lx-g)" opacity=".5" />
      {/* pressure door */}
      <ellipse cx="200" cy="215" rx="130" ry="150" fill={open ? 'url(#lx-a)' : 'url(#lx-g)'} />
      <path d="M144 352V148q0-16 16-16h80q16 0 16 16v204z" fill="#0B1417" /><path d="M152 352V152q0-12 12-12h72q12 0 12 12v200z" fill={open ? '#FFE9B8' : 'url(#lx-d)'} />{open ? <path d="M152 352V152q0-12 12-12h8v212z" fill="#46565C" /> : <g><circle cx="200" cy="196" r="24" fill="#0E2A2C" stroke="#B9C9CC" strokeWidth="5" /><circle cx="200" cy="196" r="16" fill={T} opacity=".25" /><g stroke="#C9D6D8" strokeWidth="6" fill="none" strokeLinecap="round"><circle cx="200" cy="284" r="20" /><path d="M200 262v44M178 284h44" /></g>{[164, 236].map((x) => [156, 240, 336].map((y) => <circle key={`${x}${y}`} cx={x} cy={y} r="3" fill="#1E2A2F" />))}</g>}
      <path d="M144 352h112l-6 8H150z" fill="#E0AE57" /><path d="M156 352l-4 8M172 352l-4 8M188 352l-4 8M204 352l-4 8M220 352l-4 8M236 352l-4 8" stroke="#14100a" strokeWidth="6" />
      {/* control panel */}
      <path d="M20 108h96v96H20z" fill="#3A4B52" stroke="#6A7E85" strokeWidth="2.5" /><path d="M30 118h54v34H30z" fill="#07140F" /><path d={lit[1] ? 'M34 138l8-12 8 18 8-22 8 18 6-8h8' : 'M34 138h46'} fill="none" stroke={T} strokeWidth="2.5" />{[0, 1, 2].map((i) => <circle key={i} cx="100" cy={124 + i * 13} r="4.5" fill={lit[1] ? T : '#7A2B24'} />)}{[0, 1, 2, 3].map((i) => <g key={i}><rect x={30 + i * 20} y="164" width="12" height="28" rx="3" fill="#1C282D" /><rect x={28 + i * 20} y={168 + ((i * 7) % 16)} width="16" height="8" rx="2" fill="#E0AE57" /></g>)}<path d="M68 204v28c0 14-22 8-22 26" fill="none" stroke="#C05A3E" strokeWidth="4" /><path d="M80 204v20c0 16 26 12 26 34" fill="none" stroke="#5C9AC4" strokeWidth="4" /><Tube x={128} y={146} k={0.12} c={T} />
      {/* board */}
      <path d="M248 96h130v88H248z" fill="#7A5230" /><path d="M254 102h118v76H254z" fill="#16352F" /><g fill="none" stroke="#E7F3EA" strokeWidth="2.2" opacity=".9"><circle cx="274" cy="126" r="9" /><path d="M296 117l10 18h-20zM318 117h17v17h-17z" /><circle cx="354" cy="126" r="9" /><path d="M266 152h44M266 162h30M330 150c10 0 10 16 0 16s-10-16 0-16M344 158h16" /></g><path d="M258 184h40" stroke="#F5EBDA" strokeWidth="4" strokeLinecap="round" /><Tube x={388} y={196} k={1} c={T} />
      {/* bench with scales */}
      <path d="M0 352h400v168H0z" fill="url(#lx-f)" />{[0, 1, 2, 3, 4].map((i) => <path key={i} d={`M0 ${362 + i * i * 9}h400`} stroke="#000" opacity=".25" />)}
      <path d="M8 344h196v12H8z" fill="#B4C2C4" /><path d="M14 356h184v52H14z" fill="#33444A" /><path d="M24 366h50v32H24zM82 366h50v32H82zM140 366h50v32h-50z" fill="#3F535A" stroke="#22313A" /><path d="M44 376h10M102 376h10M160 376h10" stroke="#B4C2C4" strokeWidth="3" />
      <g stroke="#E0AE57" strokeWidth="3.5" fill="none" strokeLinecap="round"><path d="M96 340v-64M80 342h32" /><path d={lit[0] ? 'M56 284h80' : 'M56 294l80-20'} /></g>{lit[0] ? <><path d="M42 316h28q-3 10-14 10t-14-10zM122 316h28q-3 10-14 10t-14-10z" fill="#E0AE57" /><path d="M56 284l-12 32M56 284l12 32M136 284l-12 32M136 284l12 32" stroke="#C99A4B" /></> : <><path d="M42 326h28q-3 10-14 10t-14-10zM122 306h28q-3 10-14 10t-14-10z" fill="#E0AE57" /><path d="M56 294l-12 32M56 294l12 32M136 274l-12 32M136 274l12 32" stroke="#C99A4B" /></>}<path d={lit[0] ? 'M46 316l4-14 10-3 6 17z' : 'M46 326l4-14 10-3 6 17z'} fill="#A98BD0" />
      <path d="M176 344l-5-1c-8-2-9-10-4-16l9-12v-14h12v14l9 12c5 6 4 14-4 16l-5 1z" fill="#16343A" stroke="#BFE2E6" strokeWidth="2" /><path d="M168 332h28l1 6q-1 4-6 4h-18q-6 0-6-4z" fill="#F08A73" /><Tube x={18} y={284} k={0.72} c={T} />
      {/* freezer vault */}
      <path d="M286 246h92v134h-92z" fill="url(#lx-z)" /><path d="M294 254h76v118h-76z" fill={lit[2] ? '#DFFBFF' : '#8FA0A4'} stroke="#55656A" strokeWidth="2" />{lit[2] ? <path d="M294 254h18v118h-18z" fill="#6E7E82" /> : null}<rect x="306" y="268" width="52" height="24" rx="3" fill="#07140F" /><text x="332" y="286" textAnchor="middle" fontSize="17" fontWeight="700" fill={T} letterSpacing="3">{lit[2] ? 'OK' : '····'}</text><circle cx="332" cy="330" r="17" fill="#55656A" /><path d="M332 316v28M318 330h28" stroke="#DCE6E8" strokeWidth="5" strokeLinecap="round" /><path d="M290 380h12v8h-12zM362 380h12v8h-12z" fill="#22313A" /><Tube x={272} y={318} k={0.42} c={T} />
      <path d="M150 520l14-100h72l14 100z" fill={T} opacity=".05" /><Dust n={22} seed={21} y0={60} y1={420} c={T} />
    </>
  );
}

/* ---------------- 4. observatory ---------------- */
function Observatory({ lit, open }: SceneProps) {
  // sky path: orrery (biggest star) -> telescope -> chest -> map
  const S = [[86, 92, 9], [156, 134, 6], [244, 72, 5.5], [318, 118, 4.5]];
  return (
    <>
      <defs><Lin id="ob-w" a="#141329" b="#231A2E" /><Lin id="ob-s" a="#0B1038" b="#3A2A6A" m="#1D1F5C" /><Glow id="ob-n" c="#8F7BFF" o={0.5} /><Glow id="ob-t" c="#FFF1C9" /><Lin id="ob-b" a="#E9BE6C" b="#8A5B1C" /><Lin id="ob-f" a="#2A2038" b="#0C0913" /><clipPath id="ob-c"><path d={open ? 'M16 210C16 88 96 20 200 20s184 68 184 190z' : 'M30 204C34 96 104 38 200 38s166 58 170 166z'} /></clipPath></defs>
      <rect width="400" height="520" fill="url(#ob-w)" />
      <path d="M0 224C0 84 88 6 200 6s200 78 200 218z" fill="#2B2440" />{[-3, -2, -1, 0, 1, 2, 3].map((i) => <path key={i} d={`M200 6Q${200 + i * 52} 70 ${200 + i * 64} 224`} fill="none" stroke="#403660" strokeWidth="2" />)}
      <g clipPath="url(#ob-c)"><rect width="400" height="230" fill="url(#ob-s)" /><ellipse cx="270" cy="96" rx="170" ry="54" fill="url(#ob-n)" transform="rotate(-24 270 96)" /><ellipse cx="110" cy="160" rx="130" ry="40" fill="url(#ob-n)" transform="rotate(-18 110 160)" />{Array.from({ length: 90 }, (_, i) => <circle key={i} className={i % 6 === 0 ? 'sc-tw' : ''} style={{ animationDelay: `${-rnd(i) * 5}s` }} cx={rnd(i + 2) * 400} cy={rnd(i * 3 + 5) * 212} r={0.4 + rnd(i * 7) * 1.1} fill="#fff" opacity={0.3 + rnd(i * 11) * 0.6} />)}
        <path d={`M${S.map(([x, y]) => `${x} ${y}`).join('L')}`} fill="none" stroke="#FFE7AE" strokeWidth="1.6" strokeDasharray="1 5" strokeLinecap="round" />
        {S.map(([x, y, r], i) => <g key={i}><circle cx={x} cy={y} r={r * 4} fill="url(#ob-t)" opacity=".75" /><path d={`M${x} ${y - r * 1.7}L${x + r * 0.4} ${y - r * 0.4}L${x + r * 1.7} ${y}L${x + r * 0.4} ${y + r * 0.4}L${x} ${y + r * 1.7}L${x - r * 0.4} ${y + r * 0.4}L${x - r * 1.7} ${y}L${x - r * 0.4} ${y - r * 0.4}z`} fill="#FFF8E2" /></g>)}
        {/* a tiny symbol of the object under each star */}
        <g fill="none" stroke="#FFE7AE" strokeWidth="1.7"><circle cx="86" cy="126" r="3" fill="#FFE7AE" /><ellipse cx="86" cy="126" rx="11" ry="4.5" /><path d="M148 164l15-9M150 168l-3-6M155 160l-2 12M155 160l5 11M164 158l-3-6" /><path d="M235 98h18v11h-18zM235 98q1-6 9-6t9 6M244 101v4" /><path d="M308 142l7-3 7 3 7-3v14l-7 3-7-3-7 3zM315 139v14M322 142v14" /></g></g>
      <path d="M0 210h400v20H0z" fill="#4A3B63" /><path d="M0 210h400v4H0z" fill="#E0AE57" opacity=".7" /><path d="M0 230h400v138H0z" fill="#1C1629" />{[28, 128, 272, 372].map((x) => <g key={x}><path d={`M${x - 9} 230h18v138h-18z`} fill="#2E2542" /><path d={`M${x - 13} 230h26v8h-26z`} fill="#4A3B63" /></g>)}
      <path d="M0 368h400v152H0z" fill="url(#ob-f)" /><ellipse cx="200" cy="432" rx="172" ry="56" fill="none" stroke="#E0AE57" strokeWidth="1.5" opacity=".4" /><ellipse cx="200" cy="432" rx="120" ry="38" fill="none" stroke="#E0AE57" opacity=".3" />
      {open ? <path d="M120 20L60 460h280L280 20z" fill="#BFCBFF" opacity=".12" /> : null}
      {/* telescope */}
      <ellipse cx="200" cy="424" rx="62" ry="10" fill="#000" opacity=".5" /><g><path d="M200 338l-34 84M200 338l34 84M200 338v80" stroke="#6E4A22" strokeWidth="8" strokeLinecap="round" /><circle cx="200" cy="334" r="11" fill="url(#ob-b)" /><g transform="rotate(-34 200 326)"><path d="M150 312h104v28H150z" fill="url(#ob-b)" /><path d="M254 306h34v40h-34z" fill="#C8963F" /><path d="M126 318h24v16h-24z" fill="#8A5B1C" /><path d="M176 312v28M230 312v28" stroke="#5a3a10" strokeWidth="3" /><path d="M288 306v40" stroke={lit[0] ? '#CFE4FF' : '#5a3a10'} strokeWidth="5" /></g></g>
      {/* orrery */}
      <ellipse cx="74" cy="408" rx="56" ry="8" fill="#000" opacity=".5" /><path d="M74 356v44M50 404h48" stroke="#C8963F" strokeWidth="6" strokeLinecap="round" /><g className={lit[1] ? 'sc-orbit' : ''} style={{ transformOrigin: '74px 344px' }}><g fill="none" stroke="#C8963F" strokeWidth="2"><ellipse cx="74" cy="344" rx="54" ry="17" /><ellipse cx="74" cy="344" rx="36" ry="11" /></g><circle cx="24" cy="338" r="8" fill="#D7705A" /><circle cx="122" cy="352" r="10" fill="#6CA5D8" /><circle cx="50" cy="336" r="6" fill="#A98BD0" /><circle cx="104" cy="337" r="5" fill="#8ED0A6" /></g><circle cx="74" cy="342" r="24" fill="url(#ob-t)" opacity=".7" /><circle cx="74" cy="342" r="13" fill="#F6C65E" />
      {/* star map */}
      <path d="M286 250h94v104h-94z" fill="#E8D7B0" /><path d="M280 244h106v9H280zM280 351h106v9H280z" fill="#7A5230" /><circle cx="333" cy="302" r="38" fill="#24305E" /><g fill="none" stroke="#E7CD8C" opacity=".9"><circle cx="333" cy="302" r="38" strokeWidth="2.5" /><circle cx="333" cy="302" r="24" opacity=".5" /><path d="M295 302h76M333 264v76" opacity=".4" /><path d="M312 290l14 9 12-13 18 6-4 20" strokeWidth="1.6" /></g>{[[312, 290], [326, 299], [338, 286], [356, 292], [352, 312]].map(([x, y]) => <circle key={x} cx={x} cy={y} r={lit[2] ? 3.6 : 2.5} fill="#FFF3CC" />)}
      {/* star chest */}
      <ellipse cx="316" cy="480" rx="58" ry="8" fill="#000" opacity=".6" /><path d="M268 440h96v38h-96z" fill="#2F3566" /><path d={lit[3] ? 'M268 426l10-22h76l10 22z' : 'M268 440l12-16h72l12 16z'} fill="#444C8A" />{lit[3] ? <path d="M270 427h92v13h-92z" fill="#FFF1C9" /> : null}<path d="M268 440h96M268 478h96M282 440v38M350 440v38" stroke="#D7AE62" strokeWidth="3.5" /><path d="M316 446l3 8 8 .5-6 5 2 8-7-4.5-7 4.5 2-8-6-5 8-.5z" fill="#F6C65E" />
      <Dust n={20} seed={33} y0={220} y1={460} c="#D9D2FF" />
    </>
  );
}

const SCENES: Record<RoomKey, (p: SceneProps) => React.ReactElement> = { library: Library, cinema: Cinema, lab: Lab, observatory: Observatory };
export function Scene({ room, lit = [false, false, false, false], open = false, whole = false }: { room: RoomKey; lit?: boolean[]; open?: boolean; whole?: boolean }) {
  const S = SCENES[room];
  return <svg viewBox="0 0 400 520" preserveAspectRatio={whole ? 'xMidYMid meet' : 'xMidYMid slice'} aria-hidden="true"><S lit={lit} open={open} /></svg>;
}
