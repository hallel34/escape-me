"""Light-bake the EscapeMe house architecture with Blender Cycles.

usage: python3 tools/bake/bake.py <house.glb> <out_dir> [size=2048] [samples=160]
  house.glb  — exported by tools/bake/export-scene.cjs (Three.js scene, Y-up)
  out_dir    — receives arch.glb (walls/floors/ceiling with UV0 + lightmap UV1) and lightmap.jpg

Requires: pip install bpy numpy  (then run tools/bake/denoise.py: pip install oidn pillow; apt install libtbb12)
The lightmap stores (irradiance-ish diffuse lighting * LM_SCALE), sRGB-encoded.
"""
import bpy, sys, os, math, time
import numpy as np

src, out = sys.argv[1], sys.argv[2]
SIZE = int(sys.argv[3]) if len(sys.argv) > 3 else 2048
SAMPLES = int(sys.argv[4]) if len(sys.argv) > 4 else 160
LM_SCALE = 0.5
POWER = 0.42  # global light power trim
os.makedirs(out, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
sc.cycles.device = 'CPU'
sc.cycles.samples = SAMPLES
sc.cycles.use_denoising = True
sc.cycles.max_bounces = 6
sc.cycles.diffuse_bounces = 4
sc.cycles.sample_clamp_indirect = 8
world = bpy.data.worlds.new('w'); sc.world = world; world.use_nodes = True
world.node_tree.nodes['Background'].inputs[0].default_value = (0.004, 0.005, 0.008, 1)

def three(x, y, z):  # Three.js (Y-up) -> Blender (Z-up)
    return (x, -z, y)

# ---- lights (mirrors the fixtures placed by House3D) ----
WARM = (1.0, 0.91, 0.80)
def ceiling_light(x, z, watts, size=0.34, y=2.63):
    d = bpy.data.lights.new('ceil', 'AREA'); d.shape = 'DISK'; d.size = size
    d.energy = watts * POWER; d.color = WARM
    o = bpy.data.objects.new('ceil', d); sc.collection.objects.link(o)
    o.location = three(x, y, z)  # default area light points down (-Z)
def bulb(x, y, z, watts, r=0.06):
    d = bpy.data.lights.new('bulb', 'POINT'); d.energy = watts * POWER; d.color = WARM; d.shadow_soft_size = r
    o = bpy.data.objects.new('bulb', d); sc.collection.objects.link(o); o.location = three(x, y, z)

ceiling_light(2.65, -2.9, 230)    # kitchen
ceiling_light(0.4, -2.6, 150)     # kitchen west (work zone)
ceiling_light(4.95, 0.6, 120)     # entrance
ceiling_light(1.1, 0.0, 90)       # hallway
ceiling_light(-3.85, 2.9, 200)    # kids
ceiling_light(1.1, 2.9, 190)      # parents
ceiling_light(4.95, 3.5, 130)     # bathroom
bulb(-3.85, 1.66, -2.1, 420, 0.1)  # living pendant
ceiling_light(-3.85, -0.3, 110)     # living south
bulb(4.15, 1.66, -2.5, 170, 0.1)   # dining pendant
bulb(-2.92, 1.5, -0.72, 45)         # floor lamp
bulb(-0.91, 1.05, 1.75, 22)         # bedside lamp
bulb(3.7, 1.16, -0.42, 30)          # entrance console lamp

# ---- collect architecture ----
def under_arch(o):
    while o:
        if o.name.startswith('ARCH'): return True
        o = o.parent
    return False
arch_objs = [o for o in sc.objects if o.type == 'MESH' and under_arch(o)]
print('arch meshes:', len(arch_objs))
bpy.ops.object.select_all(action='DESELECT')
for o in arch_objs: o.select_set(True)
bpy.context.view_layer.objects.active = arch_objs[0]
bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
bpy.ops.object.join()
arch = bpy.context.view_layer.objects.active
arch.name = 'arch'
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
me = arch.data
if not me.uv_layers: me.uv_layers.new(name='UVMap')
lm = me.uv_layers.new(name='LM')
me.uv_layers.active = lm
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.004, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
bpy.ops.uv.pack_islands(margin=0.004, rotate=True)
bpy.ops.object.mode_set(mode='OBJECT')

img = bpy.data.images.new('lightmap', SIZE, SIZE, alpha=False, float_buffer=True)
for m in me.materials:
    m.use_nodes = True
    n = m.node_tree.nodes.new('ShaderNodeTexImage'); n.image = img
    m.node_tree.nodes.active = n
sc.render.bake.margin = 6
bpy.ops.object.select_all(action='DESELECT')
arch.select_set(True); bpy.context.view_layer.objects.active = arch
t = time.time()
bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'})
print('bake seconds', round(time.time() - t, 1))

px = np.array(img.pixels[:], dtype=np.float32).reshape(SIZE, SIZE, 4)[:, :, :3]
print('lightmap mean', float(px.mean()), 'p99', float(np.percentile(px, 99)))
np.save(os.path.join(out, 'lightmap_raw.npy'), px)  # denoised + encoded by tools/bake/denoise.py

# ---- export only the architecture (no images; UV0 = albedo, UV1 = lightmap) ----
for m in me.materials:
    nt = m.node_tree
    for n in [n for n in nt.nodes if n.type == 'TEX_IMAGE']: nt.nodes.remove(n)
bpy.ops.object.select_all(action='DESELECT'); arch.select_set(True)
bpy.ops.export_scene.gltf(filepath=os.path.join(out, 'arch.glb'), export_format='GLB', use_selection=True,
                          export_image_format='NONE', export_texcoords=True, export_normals=True, export_yup=True)
print('done', [m.name for m in me.materials])
