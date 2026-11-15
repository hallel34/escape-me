import * as THREE from 'three';

import floorUrl from '../assets/tex-wood-floor.jpg';
import wallUrl from '../assets/tex-wall.jpg';
import rugUrl from '../assets/tex-rug.jpg';
import doorUrl from '../assets/tex-door.jpg';
import deskUrl from '../assets/tex-desk.jpg';
import corkUrl from '../assets/tex-cork.jpg';
import sunsetUrl from '../assets/frame-sunset.jpg';
import cameraArtUrl from '../assets/frame-camera.jpg';
import alleyUrl from '../assets/frame-alley.jpg';

/** Photoreal generated assets (v2 design overhaul) — bundled, no runtime fetch. */
export const PHOTO = {
  floor: floorUrl,
  wall: wallUrl,
  rug: rugUrl,
  door: doorUrl,
  desk: deskUrl,
  cork: corkUrl,
  sunset: sunsetUrl,
  cameraArt: cameraArtUrl,
  alley: alleyUrl,
} as const;

/**
 * Load a bundled photo as a THREE texture.
 * mirror=true (default) uses MirroredRepeatWrapping so repeats never show a hard seam.
 */
export function makePhotoTexture(
  url: string,
  opts: { repeat?: [number, number]; mirror?: boolean; anisotropy?: number } = {},
): THREE.Texture {
  const tex = new THREE.TextureLoader().load(url);
  tex.colorSpace = THREE.SRGBColorSpace;
  const wrap = opts.mirror === false ? THREE.RepeatWrapping : THREE.MirroredRepeatWrapping;
  tex.wrapS = wrap;
  tex.wrapT = wrap;
  if (opts.repeat) tex.repeat.set(opts.repeat[0], opts.repeat[1]);
  tex.anisotropy = opts.anisotropy ?? 4;
  return tex;
}

/** Soft round particle sprite (for drifting dust motes). */
export function makeDustTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,240,210,1)');
    g.addColorStop(0.4, 'rgba(255,230,180,0.45)');
    g.addColorStop(1, 'rgba(255,220,160,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Warm radial glow (light pools, bulb halos, door light-spill). */
export function makeGlowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,214,140,0.9)');
    g.addColorStop(0.35, 'rgba(255,180,84,0.38)');
    g.addColorStop(1, 'rgba(255,160,60,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeEmojiTexture(emoji: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.font = '190px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(emoji, 128, 140);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeLabelTexture(text: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 640; c.height = 160;
  const ctx = c.getContext('2d');
  if (ctx) {
    // v2 iteration: a lit brass plaque hanging over the door, not a UI pill —
    // warm bronze gradient, double gold rule, glowing cream letters.
    const grad = ctx.createLinearGradient(0, 26, 0, 134);
    grad.addColorStop(0, 'rgba(96,62,28,0.94)');
    grad.addColorStop(0.5, 'rgba(64,40,17,0.96)');
    grad.addColorStop(1, 'rgba(38,23,10,0.97)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(8, 26, 624, 108, 40);
    ctx.fill();
    ctx.strokeStyle = 'rgba(233,197,106,0.95)';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(233,197,106,0.4)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(20, 38, 600, 84, 30);
    ctx.stroke();
    ctx.font = '700 58px Heebo, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.direction = 'rtl';
    ctx.fillStyle = '#FFEBBE';
    ctx.shadowColor = 'rgba(255,176,66,0.85)';
    ctx.shadowBlur = 14;
    ctx.fillText(text, 320, 84);
    ctx.shadowBlur = 0;
    ctx.fillText(text, 320, 84);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeBadgeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.beginPath();
    ctx.arc(64, 64, 56, 0, Math.PI * 2);
    ctx.fillStyle = '#5B8C5A';
    ctx.fill();
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#FFF6E9';
    ctx.stroke();
    ctx.font = '900 68px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('✓', 64, 68);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeWoodTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#8B5E34';
    ctx.fillRect(0, 0, 512, 512);
    const plankH = 64;
    for (let y = 0; y < 512; y += plankH) {
      const shade = 0.92 + ((y / plankH) % 3) * 0.05;
      ctx.fillStyle = `rgb(${Math.round(139 * shade)},${Math.round(94 * shade)},${Math.round(52 * shade)})`;
      ctx.fillRect(0, y, 512, plankH - 3);
      ctx.fillStyle = 'rgba(60,35,15,0.55)';
      ctx.fillRect(0, y + plankH - 3, 512, 3);
      ctx.fillStyle = 'rgba(0,0,0,0.10)';
      for (let i = 0; i < 7; i++) {
        const gy = y + 8 + Math.random() * (plankH - 18);
        ctx.fillRect(0, gy, 512, 1.5);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  return tex;
}

export function makeClapperTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 48;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#111111';
    ctx.fillRect(0, 0, 256, 48);
    ctx.fillStyle = '#FFFFFF';
    for (let x = -24; x < 256; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, 48);
      ctx.lineTo(x + 24, 0);
      ctx.lineTo(x + 48, 0);
      ctx.lineTo(x + 24, 48);
      ctx.closePath();
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* ------------------------------------------------------------------ */
/* v6 lived-in textures (all canvas-generated, zero bundle cost)       */
/* ------------------------------------------------------------------ */

/** Fridge-door collage: family photos, magnets, paper notes, a list. */
export function makeFridgeCollageTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 720;
  const ctx = c.getContext('2d');
  if (ctx) {
    // fridge door base — brushed light steel
    const bg = ctx.createLinearGradient(0, 0, 512, 0);
    bg.addColorStop(0, '#cfd4d8'); bg.addColorStop(0.5, '#e8ecee'); bg.addColorStop(1, '#c3c9cd');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 720);
    ctx.fillStyle = 'rgba(120,130,138,0.35)';
    ctx.fillRect(0, 236, 512, 5); // freezer split line
    const photo = (x: number, y: number, w: number, h: number, rot: number, sky: string, ground: string) => {
      ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
      ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 3;
      ctx.fillStyle = '#fdfdf8'; ctx.fillRect(-w / 2, -h / 2, w, h + 14);
      ctx.shadowColor = 'transparent';
      const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
      g.addColorStop(0, sky); g.addColorStop(0.62, ground); g.addColorStop(1, ground);
      ctx.fillStyle = g; ctx.fillRect(-w / 2 + 7, -h / 2 + 7, w - 14, h - 14);
      // simple sun + heads silhouettes
      ctx.fillStyle = 'rgba(255,236,170,0.95)';
      ctx.beginPath(); ctx.arc(w * 0.22, -h * 0.18, 11, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(40,34,30,0.75)';
      [-0.18, 0.05, 0.26].forEach((fx, i) => {
        ctx.beginPath(); ctx.arc(w * fx, h * 0.12, 8 - i, 0, Math.PI * 2); ctx.fill();
        ctx.fillRect(w * fx - 6 + i, h * 0.12 + 6, 12 - i * 2, 16);
      });
      ctx.restore();
    };
    photo(120, 130, 150, 110, -0.06, '#8ec9e8', '#7fae5a');
    photo(330, 118, 132, 100, 0.08, '#f6c177', '#c97b4a');
    photo(215, 300, 120, 92, 0.03, '#a8d8ea', '#e8dcc0');
    photo(392, 330, 104, 84, -0.09, '#b8e0c8', '#5a8a6a');
    // paper notes with scribble lines
    const note = (x: number, y: number, w: number, h: number, rot: number, tint: string) => {
      ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
      ctx.shadowColor = 'rgba(0,0,0,0.3)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 2;
      ctx.fillStyle = tint; ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = 'rgba(70,80,110,0.55)'; ctx.lineWidth = 3;
      for (let ly = -h / 2 + 22; ly < h / 2 - 8; ly += 17) {
        ctx.beginPath(); ctx.moveTo(-w / 2 + 10, ly);
        ctx.lineTo(w / 2 - 10 - Math.random() * 22, ly); ctx.stroke();
      }
      ctx.restore();
    };
    note(105, 330, 108, 128, 0.05, '#fffbe8');
    note(300, 470, 150, 110, -0.04, '#ffffff');
    note(120, 540, 128, 96, -0.07, '#ffeef4');
    note(360, 590, 118, 140, 0.06, '#eef6ff');
    // colored round magnets
    const magnetCols = ['#e4572e', '#2a9d8f', '#f2a007', '#7a4a8c', '#2a6d8a', '#d94f30', '#5b8c5a', '#e86a92'];
    const magnetAt: [number, number][] = [[120, 62], [330, 52], [215, 238], [392, 272], [105, 262], [300, 408], [120, 486], [360, 516], [52, 440], [452, 430], [250, 640], [452, 120]];
    magnetAt.forEach(([mx, my], i) => {
      ctx.fillStyle = magnetCols[i % magnetCols.length];
      ctx.beginPath(); ctx.arc(mx, my, 13, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath(); ctx.arc(mx - 4, my - 4, 4.5, 0, Math.PI * 2); ctx.fill();
    });
    // a child's drawing (house + sun, crayon style)
    ctx.save(); ctx.translate(255, 585); ctx.rotate(-0.02);
    ctx.fillStyle = '#fdfdf6'; ctx.fillRect(-70, -58, 140, 116);
    ctx.strokeStyle = '#d94f30'; ctx.lineWidth = 4;
    ctx.strokeRect(-34, -6, 68, 48);
    ctx.beginPath(); ctx.moveTo(-42, -6); ctx.lineTo(0, -38); ctx.lineTo(42, -6); ctx.closePath(); ctx.stroke();
    ctx.strokeStyle = '#2a6d8a'; ctx.strokeRect(-9, 14, 18, 28);
    ctx.strokeStyle = '#f2a007'; ctx.beginPath(); ctx.arc(48, -34, 11, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** A single pinned paper note (scribbles only — never gameplay data). */
export function makePaperNoteTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 320;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#fffdf2';
    ctx.fillRect(0, 0, 256, 320);
    ctx.strokeStyle = 'rgba(140,170,220,0.5)'; ctx.lineWidth = 2;
    for (let y = 64; y < 300; y += 34) { ctx.beginPath(); ctx.moveTo(14, y); ctx.lineTo(242, y); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(60,70,100,0.75)'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    const scribble = (y: number, w: number) => {
      ctx.beginPath(); ctx.moveTo(26, y);
      for (let x = 26; x < 26 + w; x += 14) ctx.lineTo(x + 7, y + (Math.random() * 8 - 4));
      ctx.stroke();
    };
    scribble(52, 180); scribble(86, 200); scribble(120, 150); scribble(154, 190);
    // a little star doodle
    ctx.strokeStyle = '#e4572e'; ctx.lineWidth = 5;
    ctx.beginPath();
    for (let i = 0; i <= 5; i++) {
      const a = -Math.PI / 2 + (i * 4 * Math.PI) / 5;
      const px = 128 + Math.cos(a) * 34; const py = 248 + Math.sin(a) * 34;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Woven doormat with a simple border pattern. */
export function makeDoormatTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 160;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#6b5138'; ctx.fillRect(0, 0, 256, 160);
    for (let i = 0; i < 2600; i++) {
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(0,0,0,0.12)' : 'rgba(255,240,210,0.08)';
      ctx.fillRect(Math.random() * 256, Math.random() * 160, 3, 1.6);
    }
    ctx.strokeStyle = '#e8d9b0'; ctx.lineWidth = 7; ctx.strokeRect(14, 14, 228, 132);
    ctx.strokeStyle = 'rgba(232,217,176,0.5)'; ctx.lineWidth = 3; ctx.strokeRect(28, 28, 200, 104);
    ctx.fillStyle = '#e8d9b0';
    ctx.font = '900 44px Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('ברוכים הבאים', 128, 82);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Hallway runner — deep red with a geometric border. */
export function makeRunnerTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 512;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#7e2f26'; ctx.fillRect(0, 0, 256, 512);
    ctx.fillStyle = '#93392d'; ctx.fillRect(22, 22, 212, 468);
    ctx.strokeStyle = '#e3c98f'; ctx.lineWidth = 5; ctx.strokeRect(22, 22, 212, 468);
    ctx.strokeStyle = 'rgba(227,201,143,0.6)'; ctx.lineWidth = 2.5; ctx.strokeRect(36, 36, 184, 440);
    ctx.fillStyle = 'rgba(227,201,143,0.75)';
    for (let y = 70; y < 480; y += 68) {
      ctx.save(); ctx.translate(128, y); ctx.rotate(Math.PI / 4);
      ctx.fillRect(-17, -17, 34, 34); ctx.restore();
      ctx.fillStyle = '#5d231c';
      ctx.save(); ctx.translate(128, y); ctx.rotate(Math.PI / 4);
      ctx.fillRect(-9, -9, 18, 18); ctx.restore();
      ctx.fillStyle = 'rgba(227,201,143,0.75)';
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/** Striped bathroom towel. */
export function makeTowelTexture(base = '#eef2ee', stripe = '#2a9d8f'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 192;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = base; ctx.fillRect(0, 0, 128, 192);
    for (let i = 0; i < 1500; i++) {
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(0,0,0,0.045)' : 'rgba(255,255,255,0.5)';
      ctx.fillRect(Math.random() * 128, Math.random() * 192, 2, 2);
    }
    ctx.fillStyle = stripe;
    ctx.fillRect(0, 148, 128, 9); ctx.fillRect(0, 164, 128, 5);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function disposeMaps(m: THREE.Material): void {
  const mm = m as THREE.Material & Record<'map' | 'normalMap' | 'roughnessMap' | 'alphaMap', THREE.Texture | null | undefined>;
  mm.map?.dispose(); mm.normalMap?.dispose(); mm.roughnessMap?.dispose(); mm.alphaMap?.dispose();
}

/** Dispose every geometry / material / texture under an object tree. */
export function disposeObject(root: THREE.Object3D): void {
  root.traverse((o) => {
    const withGeo = o as THREE.Object3D & { geometry?: THREE.BufferGeometry };
    if (withGeo.geometry) withGeo.geometry.dispose();
    const withMat = o as THREE.Object3D & { material?: THREE.Material | THREE.Material[] };
    const mats = withMat.material;
    if (Array.isArray(mats)) {
      mats.forEach((m) => {
        disposeMaps(m);
        m.dispose();
      });
    } else if (mats) {
      disposeMaps(mats);
      mats.dispose();
    }
  });
}

/** Four-point warm sparkle used as the in-world "something to do here" marker. */
export function makeSparkleTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,250,225,1)');
    g.addColorStop(0.18, 'rgba(255,226,150,0.75)');
    g.addColorStop(0.5, 'rgba(255,200,100,0.16)');
    g.addColorStop(1, 'rgba(255,190,90,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = 'rgba(255,248,220,0.95)';
    ctx.beginPath();
    ctx.moveTo(64, 4); ctx.quadraticCurveTo(67, 61, 124, 64); ctx.quadraticCurveTo(67, 67, 64, 124);
    ctx.quadraticCurveTo(61, 67, 4, 64); ctx.quadraticCurveTo(61, 61, 64, 4);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}


/* ================================================================== */
/* v11 realism pass — procedural PBR detail (no downloads)             */
/* ================================================================== */
function lcg(seed: number): () => number {
  let s = seed % 2147483647; if (s <= 0) s += 2147483646;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

/** Tangent-space normal map from the luminance of a (tileable) canvas. */
export function normalFromCanvas(src: HTMLCanvasElement, strength: number): THREE.CanvasTexture {
  const w = src.width; const h = src.height;
  const out = document.createElement('canvas');
  out.width = w; out.height = h;
  const sctx = src.getContext('2d'); const octx = out.getContext('2d');
  if (sctx && octx) {
    const sd = sctx.getImageData(0, 0, w, h).data;
    const img = octx.createImageData(w, h);
    const lum = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) lum[i] = (sd[i * 4] * 0.3 + sd[i * 4 + 1] * 0.59 + sd[i * 4 + 2] * 0.11) / 255;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const xl = lum[y * w + ((x + w - 1) % w)]; const xr = lum[y * w + ((x + 1) % w)];
      const yu = lum[((y + h - 1) % h) * w + x]; const yd = lum[((y + 1) % h) * w + x];
      const dx = (xl - xr) * strength; const dy = (yu - yd) * strength;
      const inv = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      const o = (y * w + x) * 4;
      img.data[o] = (dx * inv * 0.5 + 0.5) * 255;
      img.data[o + 1] = (-dy * inv * 0.5 + 0.5) * 255;
      img.data[o + 2] = (inv * 0.5 + 0.5) * 255;
      img.data[o + 3] = 255;
    }
    octx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(out);
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function tiling(c: HTMLCanvasElement, srgb = true): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(c);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Neutral, light wood grain (grain runs along U). It is deliberately pale so
 * a vertex colour can tint it oak / walnut / painted. Tiles in both axes.
 * One texture = 1 m of board along U, 0.5 m across.
 */
export function makeWoodGrainSet(): { map: THREE.CanvasTexture; normalMap: THREE.CanvasTexture } {
  const W = 512; const H = 256;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  if (ctx) {
    const rnd = lcg(4711);
    ctx.fillStyle = '#e4d6c0'; ctx.fillRect(0, 0, W, H);
    // broad growth bands
    for (let i = 0; i < 26; i++) {
      const y = rnd() * H; const bh = 6 + rnd() * 26;
      ctx.fillStyle = rnd() > 0.5 ? `rgba(120,84,48,${0.05 + rnd() * 0.07})` : `rgba(255,244,222,${0.06 + rnd() * 0.08})`;
      for (const oy of [-H, 0, H]) ctx.fillRect(0, y + oy, W, bh);
    }
    // fine grain lines: slightly wavy, periodic in x so the texture tiles
    for (let i = 0; i < 230; i++) {
      const y0 = rnd() * H; const amp = 0.6 + rnd() * 2.6; const k = 1 + Math.floor(rnd() * 3); const ph = rnd() * 6.28;
      const dark = rnd() > 0.28;
      ctx.strokeStyle = dark ? `rgba(98,64,34,${0.07 + rnd() * 0.2})` : `rgba(255,246,228,${0.08 + rnd() * 0.14})`;
      ctx.lineWidth = 0.5 + rnd() * 1.1;
      for (const oy of [-H, 0, H]) {
        ctx.beginPath();
        for (let x = 0; x <= W; x += 8) {
          const y = y0 + oy + Math.sin((x / W) * Math.PI * 2 * k + ph) * amp;
          if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }
    // pores
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = `rgba(90,58,30,${0.05 + rnd() * 0.1})`;
      ctx.fillRect(rnd() * W, rnd() * H, 3 + rnd() * 9, 0.8);
    }
  }
  return { map: tiling(c), normalMap: normalFromCanvas(c, 2.2) };
}

/** Plain-weave cloth (pale, tintable by vertex colour). One texture = 12.5 cm. */
export function makeFabricSet(): { map: THREE.CanvasTexture; normalMap: THREE.CanvasTexture } {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = S; c.height = S;
  const ctx = c.getContext('2d');
  if (ctx) {
    const rnd = lcg(991);
    ctx.fillStyle = '#d9d6d0'; ctx.fillRect(0, 0, S, S);
    const cell = 4;
    for (let y = 0; y < S; y += cell) for (let x = 0; x < S; x += cell) {
      const over = ((x / cell) + (y / cell)) % 2 === 0;
      const v = Math.round((rnd() - 0.5) * 16);
      const b = over ? 236 + v : 196 + v;
      ctx.fillStyle = `rgb(${b},${b},${b})`;
      if (over) ctx.fillRect(x, y + 0.5, cell, cell - 1); else ctx.fillRect(x + 0.5, y, cell - 1, cell);
    }
  }
  return { map: tiling(c), normalMap: normalFromCanvas(c, 1.6) };
}

/**
 * Contact-shadow atlas (white RGB, alpha = darkness):
 *   left half  — soft rounded blob (under furniture)
 *   right half — one-sided gradient, dark at v=0 (wall/floor creases, behind furniture)
 */
export function makeShadowAtlas(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(256, 128);
    const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    for (let y = 0; y < 128; y++) for (let x = 0; x < 256; x++) {
      let a: number;
      if (x < 128) {
        const u = Math.abs((x + 0.5) / 64 - 1); const v = Math.abs((y + 0.5) / 64 - 1);
        // rounded-rect distance: 0 in the core, 1 at the quad edge
        const core = 0.42;
        const du = Math.max(0, u - core) / (1 - core); const dv = Math.max(0, v - core) / (1 - core);
        const d = Math.min(1, Math.sqrt(du * du + dv * dv));
        a = 1 - sm(0, 1, d);
      } else {
        const v = 1 - (y + 0.5) / 128; // canvas top = v 1
        const u = Math.abs((x - 128 + 0.5) / 64 - 1);
        a = Math.pow(1 - v, 2.2) * (1 - sm(0.8, 1, u));
      }
      const o = (y * 256 + x) * 4;
      img.data[o] = 255; img.data[o + 1] = 255; img.data[o + 2] = 255; img.data[o + 3] = Math.round(a * 255);
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Woven rug with a border; `kind` picks the palette / motif. */
export function makeWovenRugTexture(kind: 'kids' | 'berber' | 'bath'): THREE.CanvasTexture {
  const W = 512; const H = 320;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  if (ctx) {
    const rnd = lcg(kind === 'kids' ? 31 : kind === 'berber' ? 77 : 53);
    const base = kind === 'kids' ? '#e9e0cf' : kind === 'berber' ? '#e6dccb' : '#dfe6e3';
    ctx.fillStyle = base; ctx.fillRect(0, 0, W, H);
    if (kind === 'kids') {
      const cols = ['#e7a9a0', '#9fc3b8', '#f0cf8e', '#b9c7e0'];
      for (let i = 0; i < 9; i++) for (let j = 0; j < 5; j++) {
        ctx.fillStyle = cols[(i * 3 + j * 5) % cols.length];
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        ctx.arc(52 + i * 51, 48 + j * 56 + (i % 2) * 12, 15, Math.PI, 0);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#c9b89b'; ctx.lineWidth = 7; ctx.strokeRect(12, 12, W - 24, H - 24);
    } else if (kind === 'berber') {
      ctx.strokeStyle = 'rgba(70,58,46,0.78)'; ctx.lineWidth = 3.2; ctx.lineJoin = 'round';
      const dx = 64; const dy = 53;
      for (let j = -1; j < 7; j++) {
        ctx.beginPath();
        for (let i = 0; i <= W / dx; i++) {
          const x = i * dx; const y = j * dy + (i % 2 === 0 ? 0 : dy) + (rnd() - 0.5) * 3;
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.beginPath();
        for (let i = 0; i <= W / dx; i++) {
          const x = i * dx; const y = j * dy + (i % 2 === 0 ? dy : 0) + (rnd() - 0.5) * 3;
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    } else {
      ctx.strokeStyle = 'rgba(120,150,150,0.5)'; ctx.lineWidth = 5;
      for (let y = 26; y < H; y += 30) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    }
    // pile: fine noise + weave rows
    for (let i = 0; i < 16000; i++) {
      ctx.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(60,45,30,0.09)';
      ctx.fillRect(rnd() * W, rnd() * H, 2, 2);
    }
    ctx.fillStyle = 'rgba(60,45,30,0.05)';
    for (let y = 0; y < H; y += 4) ctx.fillRect(0, y, W, 1);
    // soft darker rim so the rug reads as thick
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, 'rgba(60,40,20,0.22)'); g.addColorStop(0.05, 'rgba(60,40,20,0)');
    g.addColorStop(0.95, 'rgba(60,40,20,0)'); g.addColorStop(1, 'rgba(60,40,20,0.22)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** A sheet of four calm, original wall-art pieces (2x2 atlas, each cell 256x320). */
export function makeArtAtlas(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 640;
  const ctx = c.getContext('2d');
  if (ctx) {
    const rnd = lcg(2026);
    const cell = (i: number, draw: (x: number, y: number) => void) => {
      const x = (i % 2) * 256; const y = Math.floor(i / 2) * 320;
      ctx.save(); ctx.beginPath(); ctx.rect(x, y, 256, 320); ctx.clip();
      ctx.fillStyle = '#f4efe6'; ctx.fillRect(x, y, 256, 320); // paper / mat
      draw(x, y);
      ctx.restore();
    };
    // 0: dune landscape in warm bands
    cell(0, (x, y) => {
      const bands = ['#e9d3b4', '#e2b98f', '#cf9569', '#a8704e', '#6f5646', '#3f4a52'];
      ctx.fillStyle = '#f1e2cb'; ctx.fillRect(x + 26, y + 30, 204, 260);
      bands.forEach((col, k) => {
        ctx.fillStyle = col; ctx.beginPath();
        const by = y + 120 + k * 30;
        ctx.moveTo(x + 26, y + 290); ctx.lineTo(x + 26, by);
        for (let t = 0; t <= 10; t++) ctx.lineTo(x + 26 + t * 20.4, by + Math.sin(t * 0.7 + k * 1.3) * 14);
        ctx.lineTo(x + 230, y + 290); ctx.fill();
      });
      ctx.fillStyle = '#e8a25e'; ctx.beginPath(); ctx.arc(x + 170, y + 92, 24, 0, Math.PI * 2); ctx.fill();
    });
    // 1: botanical line drawing
    cell(1, (x, y) => {
      ctx.strokeStyle = '#4c5d45'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x + 128, y + 285); ctx.quadraticCurveTo(x + 118, y + 170, x + 132, y + 50); ctx.stroke();
      for (let k = 0; k < 7; k++) {
        const t = k / 7; const sy = y + 250 - t * 180; const side = k % 2 === 0 ? 1 : -1;
        ctx.fillStyle = k % 3 === 0 ? '#7d9470' : '#5f7a57';
        ctx.beginPath();
        ctx.ellipse(x + 126 + side * 36, sy - 16, 34 - t * 12, 12 - t * 3, side * -0.6, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    // 2: soft abstract arches
    cell(2, (x, y) => {
      const cols = ['#c98f73', '#e3c29b', '#8fa39b', '#44586e'];
      cols.forEach((col, k) => {
        ctx.strokeStyle = col; ctx.lineWidth = 20;
        ctx.beginPath(); ctx.arc(x + 128, y + 250, 96 - k * 25, Math.PI, 0); ctx.stroke();
      });
      ctx.fillStyle = '#d9a441'; ctx.beginPath(); ctx.arc(x + 196, y + 70, 16, 0, Math.PI * 2); ctx.fill();
    });
    // 3: kids — hot-air balloon over hills
    cell(3, (x, y) => {
      ctx.fillStyle = '#dcebf0'; ctx.fillRect(x + 20, y + 24, 216, 272);
      ctx.fillStyle = '#a9c9a0'; ctx.beginPath(); ctx.ellipse(x + 90, y + 310, 150, 70, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#8fb58a'; ctx.beginPath(); ctx.ellipse(x + 210, y + 320, 120, 60, 0, 0, Math.PI * 2); ctx.fill();
      const stripes = ['#e4572e', '#f2c14e', '#e4572e', '#f2c14e', '#e4572e'];
      stripes.forEach((col, k) => {
        ctx.fillStyle = col; ctx.beginPath();
        ctx.ellipse(x + 128, y + 120, 56 - k * 12, 68, 0, 0, Math.PI * 2); ctx.fill();
      });
      ctx.strokeStyle = '#6b4a2c'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x + 100, y + 178); ctx.lineTo(x + 116, y + 214); ctx.moveTo(x + 156, y + 178); ctx.lineTo(x + 140, y + 214); ctx.stroke();
      ctx.fillStyle = '#8a5a2e'; ctx.fillRect(x + 114, y + 214, 28, 20);
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      [[54, 70, 20], [196, 150, 16]].forEach(([cx, cy, r]) => { ctx.beginPath(); ctx.arc(x + cx, y + cy, r, 0, Math.PI * 2); ctx.arc(x + cx + r, y + cy + 4, r * 0.8, 0, Math.PI * 2); ctx.fill(); });
    });
    // paper tooth
    for (let i = 0; i < 9000; i++) {
      ctx.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(40,30,20,0.05)';
      ctx.fillRect(rnd() * 512, rnd() * 640, 1.5, 1.5);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
