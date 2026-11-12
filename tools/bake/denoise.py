"""Denoise + encode the raw lightmap from bake.py (Intel OIDN, RTLightmap filter).
usage: python3 tools/bake/denoise.py <out_dir>   -> writes <out_dir>/lightmap.jpg
Kept separate from bake.py because bpy bundles its own OIDN/TBB."""
import sys, os
import numpy as np, oidn
from PIL import Image

out = sys.argv[1]
LM_SCALE = 0.5
px = np.ascontiguousarray(np.load(os.path.join(out, 'lightmap_raw.npy')).astype(np.float32))
h, w, _ = px.shape
# fill empty atlas texels from their neighbours so island borders do not darken
mask = px.sum(axis=2) > 1e-5
for _ in range(8):  # dilate valid texels outward
    acc = np.zeros_like(px); cnt = np.zeros(px.shape[:2], np.float32)
    for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
        acc += np.roll(px * mask[:, :, None], (dy, dx), (0, 1)); cnt += np.roll(mask, (dy, dx), (0, 1))
    grow = (~mask) & (cnt > 0)
    px[grow] = acc[grow] / cnt[grow][:, None]
    mask = mask | grow
px = np.ascontiguousarray(px)
res = np.zeros_like(px)
dev = oidn.NewDevice(); oidn.CommitDevice(dev)
f = oidn.NewFilter(dev, 'RTLightmap')
oidn.SetSharedFilterImage(f, 'color', px, oidn.FORMAT_FLOAT3, w, h)
oidn.SetSharedFilterImage(f, 'output', res, oidn.FORMAT_FLOAT3, w, h)
oidn.CommitFilter(f); oidn.ExecuteFilter(f)
print('oidn error:', oidn.GetDeviceError(dev))
enc = np.clip(res * LM_SCALE, 0, 1) ** (1 / 2.2)
Image.fromarray((np.flipud(enc) * 255 + 0.5).astype(np.uint8)).save(os.path.join(out, 'lightmap.jpg'), quality=90)
print('mean', float(res.mean()), 'p99', float(np.percentile(res, 99)), 'clipped%', float((res * LM_SCALE > 1).mean() * 100))
