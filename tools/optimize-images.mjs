// Big 3D-house JPEG textures -> webp (max width 1280). usage: node tools/optimize-images.mjs
// needs: npm i --no-save sharp   (sharp is a devDependency)
// Kept as-is on purpose: baked/lightmap.jpg (baked UV1 lightmap, must stay byte-identical),
// small (<350 KB) CSS/UI textures (referenced from several .css files).
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
const dir = new URL('../src/assets/', import.meta.url).pathname;
for (const name of ['tex-kitchen-tile', 'tex-bathroom-tile']) {
  const src = path.join(dir, name + '.jpg');
  if (!fs.existsSync(src)) { console.log('skip', name); continue; }
  const out = path.join(dir, name + '.webp');
  await sharp(src).resize({ width: 1280, withoutEnlargement: true }).webp({ quality: 85, effort: 6 }).toFile(out);
  console.log(name, (fs.statSync(src).size / 1024).toFixed(0), 'KB jpg ->', (fs.statSync(out).size / 1024).toFixed(0), 'KB webp');
}
