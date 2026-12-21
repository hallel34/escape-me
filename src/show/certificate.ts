import type { Tier } from './engine';
import { AVATARS } from './engine';

export interface CertData { player: string; avatar: number; celebrant: string; tier: Tier; prize: string; stars: number; maxStars: number; total: number; time: string; date: string; place: number }

const TIER: Record<Tier, [string, string, string]> = { bronze: ['#F4C295', '#B9713A', 'ארד'], silver: ['#FFFFFF', '#AEB9C4', 'כסף'], gold: ['#FFF0B8', '#E9B23C', 'זהב'] };

/** Winner's certificate as a 1080x1350 PNG (portrait: fits WhatsApp and Instagram). Drawn locally, nothing is uploaded. */
export async function drawCertificate(d: CertData): Promise<Blob> {
  await Promise.all(['900 60px "Frank Ruhl Libre"', '800 40px Heebo'].map((f) => document.fonts?.load(f, 'אבA1').catch(() => undefined)));
  const W = 1080; const H = 1350;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'); if (!g) throw new Error('no 2d canvas');
  const [hi, mid, tierName] = TIER[d.tier];
  g.direction = 'rtl'; g.textAlign = 'center';
  // velvet with folds
  for (let x = 0; x < W; x += 4) { const f = 0.5 + 0.5 * Math.sin(x / 27 + Math.sin(x / 90)); g.fillStyle = `rgb(${52 + f * 62},${8 + f * 10},${20 + f * 18})`; g.fillRect(x, 0, 4, H); }
  let gr = g.createRadialGradient(W / 2, 430, 60, W / 2, 520, 900); gr.addColorStop(0, 'rgba(255,214,130,.36)'); gr.addColorStop(0.45, 'rgba(60,10,20,.1)'); gr.addColorStop(1, 'rgba(8,2,2,.86)');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  // confetti (fixed pattern)
  for (let i = 0; i < 90; i++) { const x = (i * 389) % W; const y = (i * 577) % H; g.save(); g.translate(x, y); g.rotate(i); g.globalAlpha = 0.6; g.fillStyle = ['#F3BF45', '#E4572E', '#1F8A8C', '#FFF3C2'][i % 4]; g.fillRect(-7, -4, 14, 8); g.restore(); }
  // frame + bulbs
  const gold = g.createLinearGradient(0, 0, W, H); gold.addColorStop(0, hi); gold.addColorStop(0.5, mid); gold.addColorStop(1, hi);
  const rr = (x: number, y: number, w: number, h: number, r: number) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  g.strokeStyle = gold; g.lineWidth = 10; rr(36, 36, W - 72, H - 72, 44); g.stroke(); g.lineWidth = 3; rr(76, 76, W - 152, H - 152, 26); g.stroke();
  g.shadowColor = '#FFB52E'; g.shadowBlur = 18; g.fillStyle = '#FFF0C0';
  for (let x = 90; x <= W - 90; x += 50) for (const y of [56, H - 56]) { g.beginPath(); g.arc(x, y, 6.5, 0, 7); g.fill(); }
  for (let y = 106; y <= H - 100; y += 50) for (const x of [56, W - 56]) { g.beginPath(); g.arc(x, y, 6.5, 0, 7); g.fill(); }
  g.shadowBlur = 0;
  const fit = (t: string, size: number, font: (s: number) => string, max: number) => { let s = size; do { g.font = font(s); s -= 2; } while (g.measureText(t).width > max && s > 18); };
  const disp = (s: number) => `900 ${s}px "Frank Ruhl Libre", Heebo, serif`; const body = (s: number) => `700 ${s}px Heebo, sans-serif`;
  g.fillStyle = mid; g.font = body(34); g.fillText('EscapeMe · תעודת הצטיינות', W / 2, 158);
  // medallion
  const my = 330; g.beginPath(); for (let i = 0; i < 48; i++) { const a = (i / 48) * Math.PI * 2; const r = i % 2 ? 128 : 142; g.lineTo(W / 2 + Math.cos(a) * r, my + Math.sin(a) * r); } g.closePath(); g.fillStyle = gold; g.fill();
  g.beginPath(); g.arc(W / 2, my, 108, 0, 7); g.fillStyle = '#3A0E17'; g.fill();
  g.font = '120px "Apple Color Emoji","Noto Color Emoji",sans-serif'; g.textBaseline = 'middle'; g.fillText(AVATARS[d.avatar] ?? AVATARS[0], W / 2, my + 8); g.textBaseline = 'alphabetic';
  g.fillStyle = '#FFF6E9'; fit(d.player, 108, disp, 820); g.fillText(d.player, W / 2, 590);
  g.fillStyle = '#F4DDB4'; const line = `פתרו את תיבת הבריחה של ${d.celebrant}`; fit(line, 40, body, 860); g.fillText(line, W / 2, 652);
  // stars
  const n = d.maxStars; const step = Math.min(58, 840 / Math.max(1, n));
  for (let i = 0; i < n; i++) { const x = W / 2 + ((n - 1) / 2 - i) * step; g.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k * Math.PI) / 5; const r = (k % 2 ? 0.45 : 1) * step * 0.44; g.lineTo(x + Math.cos(a) * r, 720 + Math.sin(a) * r); } g.closePath(); g.fillStyle = i < d.stars ? '#F6C44C' : 'rgba(255,240,205,.14)'; g.fill(); }
  // prize ticket
  gr = g.createLinearGradient(0, 780, 0, 1010); gr.addColorStop(0, '#FFF8E8'); gr.addColorStop(1, '#F3DCA8'); g.fillStyle = gr; rr(130, 780, W - 260, 230, 26); g.fill();
  g.globalCompositeOperation = 'source-over'; g.fillStyle = '#4A0F1D'; for (const x of [130, W - 130]) { g.beginPath(); g.arc(x, 895, 24, 0, 7); g.fill(); }
  g.fillStyle = '#9A5A10'; g.font = body(32); g.fillText(`הפרס מתיבת ה${tierName}`, W / 2, 838);
  g.fillStyle = '#3A1D0C';
  // the largest size at which the whole prize fits: a promise is never cut
  let size = 56; let lines: string[] = [];
  do {
    size -= 4; lines = ['']; g.font = disp(size);
    for (const w of d.prize.split(/\s+/)) { const t = `${lines[lines.length - 1]} ${w}`.trim(); if (g.measureText(t).width > 700 && lines[lines.length - 1]) lines.push(w); else lines[lines.length - 1] = t; }
  } while (size > 24 && lines.length * size > 128);
  const lh = size * 1.15; const y0 = 925 - ((lines.length - 1) * lh) / 2;
  lines.forEach((l, i) => { fit(l, size, disp, 720); g.fillText(l, W / 2, y0 + i * lh); });
  // numbers
  ([['ניקוד', String(d.total)], ['זמן פתרון', d.time], ['מקום בטבלה', String(d.place)]] as const).forEach(([k, v], i) => { const x = W / 2 + (1 - i) * 290; g.fillStyle = '#FFE9B0'; g.font = disp(76); g.fillText(v, x, 1130); g.fillStyle = '#E2BE86'; g.font = body(30); g.fillText(k, x, 1178); });
  g.fillStyle = 'rgba(255,240,210,.75)'; g.font = body(28); g.fillText(d.date, W / 2, 1250);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('png failed'))), 'image/png'));
}

/** Share sheet with the picture when the phone supports it, otherwise a download. */
export async function shareCertificate(d: CertData): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const blob = await drawCertificate(d);
  const file = new File([blob], 'escapeme-certificate.png', { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return 'shared'; }
    catch (e) { if ((e as Error).name === 'AbortError') return 'cancelled'; }
  }
  const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = file.name; a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'downloaded';
}
export async function shareText(text: string): Promise<'shared' | 'copied' | 'failed' | 'cancelled'> {
  if (navigator.share && window.matchMedia?.('(pointer: coarse)').matches) {
    try { await navigator.share({ text }); return 'shared'; } catch (e) { if ((e as Error).name === 'AbortError') return 'cancelled'; }
  }
  try { await navigator.clipboard.writeText(text); return 'copied'; } catch { return 'failed'; }
}
