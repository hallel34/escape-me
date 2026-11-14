/**
 * Client-side image compression for the photo puzzle (v9).
 * A photo travels inside the share link, so it must be tiny: at most
 * 600x450, WebP q0.75, and under ~30 KB (quality, then size, step down
 * until it fits). Browsers that cannot encode WebP fall back to JPEG.
 */
export const PHOTO_MAX_W = 600;
export const PHOTO_MAX_H = 450;
export const PHOTO_TARGET_BYTES = 30 * 1024;
const QUALITIES = [0.75, 0.65, 0.55, 0.45, 0.36];

/** Bytes of the binary payload of a base64 data URL. */
export function dataUrlBytes(dataUrl: string): number {
  const i = dataUrl.indexOf(',');
  const b64 = i >= 0 ? dataUrl.slice(i + 1) : dataUrl;
  return Math.floor((b64.length * 3) / 4) - (b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0);
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image could not be decoded'));
    img.src = src;
  });
}

function encode(img: HTMLImageElement, w: number, h: number, quality: number): string {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas 2d context unavailable');
  ctx.fillStyle = '#ffffff'; // transparent PNGs get a white backing
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, w, h);
  const webp = canvas.toDataURL('image/webp', quality);
  // unsupported type => the browser silently returns PNG; use JPEG instead
  return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', quality);
}

/** Compress any image source (object URL / data URL) to the share-link budget. */
export async function compressImageSource(src: string): Promise<{ dataUrl: string; bytes: number; width: number; height: number }> {
  const img = await loadImage(src);
  const iw = img.naturalWidth || img.width; const ih = img.naturalHeight || img.height;
  if (!iw || !ih) throw new Error('image has no size');
  let scale = Math.min(1, PHOTO_MAX_W / iw, PHOTO_MAX_H / ih);
  let best = '';
  for (let pass = 0; pass < 6; pass++) {
    const w = Math.max(1, Math.round(iw * scale)); const h = Math.max(1, Math.round(ih * scale));
    for (const q of QUALITIES) {
      best = encode(img, w, h, q);
      if (dataUrlBytes(best) <= PHOTO_TARGET_BYTES) return { dataUrl: best, bytes: dataUrlBytes(best), width: w, height: h };
    }
    scale *= 0.82; // still too heavy at the lowest quality: shrink and retry
  }
  const w = Math.max(1, Math.round(iw * scale)); const h = Math.max(1, Math.round(ih * scale));
  return { dataUrl: best, bytes: dataUrlBytes(best), width: w, height: h };
}

export async function compressImageFile(file: File): Promise<{ dataUrl: string; bytes: number; width: number; height: number }> {
  const url = URL.createObjectURL(file);
  try { return await compressImageSource(url); } finally { URL.revokeObjectURL(url); }
}

/** True for an embedded image that is over budget (old saves / imported JSON) and should be re-compressed. */
export function needsCompression(imageUrl: string): boolean {
  return imageUrl.startsWith('data:image/') && !imageUrl.startsWith('data:image/svg') && dataUrlBytes(imageUrl) > PHOTO_TARGET_BYTES;
}
