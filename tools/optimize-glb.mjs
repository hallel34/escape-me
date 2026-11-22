// Re-compress the GLBs the app imports: meshopt geometry + webp textures, capped size.
// usage (needs one-off deps, not part of the app):  npm i --no-save @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer sharp
//   node tools/optimize-glb.mjs src/assets/models/ph-*.glb src/assets/car.glb
// Geometry is only simplified when SIMPLIFY=<ratio> is set (e.g. SIMPLIFY=0.6 for car.glb); default is lossless-ish quantization only. The baked arch.glb (lightmap UV1) is deliberately left alone.
// Runtime: GLTFLoader must have setMeshoptDecoder(MeshoptDecoder) (done in House3D / LifeOrderRace).
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, textureCompress, meshopt, resample, weld, simplify } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'node:fs';

await MeshoptEncoder.ready; await MeshoptDecoder.ready; await MeshoptSimplifier.ready;
const RATIO = Number(process.env.SIMPLIFY || 0);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const MAX = Number(process.env.TEX_MAX || 1024);
let before = 0, after = 0;
for (const f of process.argv.slice(2)) {
  const doc = await io.read(f);
  const b = fs.statSync(f).size;
  await doc.transform(
    dedup(), resample(), prune(),
    ...(RATIO ? [weld(), simplify({ simplifier: MeshoptSimplifier, ratio: RATIO, error: 0.002, lockBorder: true })] : []),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [MAX, MAX], quality: Number(process.env.TEX_Q || 78) }),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
  );
  await io.write(f, doc);
  const a = fs.statSync(f).size; before += b; after += a;
  console.log(f.split('/').pop().padEnd(24), (b / 1024).toFixed(0).padStart(6), '->', (a / 1024).toFixed(0).padStart(6), 'KB');
}
console.log('total', (before / 1048576).toFixed(2), '->', (after / 1048576).toFixed(2), 'MB');
