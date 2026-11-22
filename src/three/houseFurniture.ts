/**
 * houseFurniture.ts — v11 realism pass.
 *
 * Procedural furniture that replaces the remaining low-poly "Kenney" models
 * (wardrobes, doors, beds, kitchen run, fridge, bathroom fixtures, shelving,
 * lamps) plus the cheap grounding that makes furniture sit in the baked room:
 * blob contact shadows, wall/floor crease AO and warm light washes.
 *
 * Phone budget rules used throughout:
 *  - every part is written into a `Kit`, which MERGES all parts of a zone into
 *    one mesh per material (vertex colours carry the per-part tint), so a whole
 *    room of new furniture costs ~6 draw calls;
 *  - rounded edges come from RoundedBoxGeometry at 1 segment (108 tris/part);
 *  - fake AO is baked into vertex colours (darker toward the floor) — free;
 *  - shadows / light washes are two merged decal meshes for the whole house;
 *  - no lights, no shadow maps, no post-processing.
 *
 * Nothing here knows about gameplay: colliders, anchors and hotspots stay in
 * House3D (the colliders of replaced models are kept byte-identical there).
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeArtAtlas, makeFabricSet, makeShadowAtlas, makeWoodGrainSet, makeWovenRugTexture } from './canvasTextures';

/* ------------------------------------------------------------------ */
/* Materials                                                           */
/* ------------------------------------------------------------------ */
export type MatKey = 'wood' | 'paint' | 'fabric' | 'metal' | 'ceramic' | 'gloss' | 'glow' | 'glass' | 'art';

export interface FurnMats {
  mats: Record<MatKey, THREE.Material>;
  shadow: THREE.Material;
  wash: THREE.Material;
}

/** metres of surface covered by one texture repeat, per material: [along grain, across] */
const UV_SIZE: Partial<Record<MatKey, [number, number]>> = {
  wood: [1.0, 0.5],
  fabric: [0.125, 0.125],
};

export function makeFurnitureMaterials(): FurnMats {
  const wood = makeWoodGrainSet();
  const fabric = makeFabricSet();
  const atlas = makeShadowAtlas();
  const mats: Record<MatKey, THREE.Material> = {
    wood: new THREE.MeshStandardMaterial({
      map: wood.map, normalMap: wood.normalMap, normalScale: new THREE.Vector2(0.35, 0.35),
      roughness: 0.58, vertexColors: true, envMapIntensity: 1.8,
    }),
    paint: new THREE.MeshStandardMaterial({ roughness: 0.48, vertexColors: true, envMapIntensity: 2.4 }),
    fabric: new THREE.MeshStandardMaterial({
      map: fabric.map, normalMap: fabric.normalMap, normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.96, vertexColors: true, envMapIntensity: 2.0,
    }),
    metal: new THREE.MeshStandardMaterial({ metalness: 0.9, roughness: 0.32, vertexColors: true }),
    ceramic: new THREE.MeshStandardMaterial({ roughness: 0.16, vertexColors: true, envMapIntensity: 2.2 }),
    gloss: new THREE.MeshStandardMaterial({ roughness: 0.07, metalness: 0.92, vertexColors: true, envMapIntensity: 3.2 }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    glass: new THREE.MeshStandardMaterial({
      color: 0xdfeeee, roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.2,
      depthWrite: false, vertexColors: true, side: THREE.DoubleSide,
    }),
    art: new THREE.MeshStandardMaterial({ map: makeArtAtlas(), roughness: 0.85, vertexColors: true }),
  };
  const shadow = new THREE.MeshBasicMaterial({
    map: atlas, vertexColors: true, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const wash = new THREE.MeshBasicMaterial({
    map: atlas, vertexColors: true, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, toneMapped: false,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  });
  return { mats, shadow, wash };
}

/* ------------------------------------------------------------------ */
/* Kit: merge-by-material geometry batcher                             */
/* ------------------------------------------------------------------ */
interface PartOpts {
  /** tint (sRGB hex) */
  c?: number;
  /** corner radius (rbox) */
  r?: number;
  /** rounded-box segments (1 = cheap chamfer with smooth normals) */
  seg?: number;
  rx?: number; ry?: number; rz?: number;
  /** grain axis in the part's own frame (default: its longest side) */
  grain?: 0 | 1 | 2;
  /** keep the geometry's own UVs (atlas-mapped art) */
  keepUV?: boolean;
  /** extra brightness multiplier (fake AO for recessed parts) */
  ao?: number;
}

let uvSeed = 1;
const uvRand = () => { uvSeed = (uvSeed * 16807) % 2147483647; return uvSeed / 2147483647; };

const tmpColor = new THREE.Color();
const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler();
const ONE = new THREE.Vector3(1, 1, 1);

export class Kit {
  private parts = new Map<MatKey, THREE.BufferGeometry[]>();
  private readonly fm: FurnMats;
  private readonly floorAO: boolean;

  constructor(fm: FurnMats, floorAO = true) { this.fm = fm; this.floorAO = floorAO; }

  /** A local frame: origin on the floor, +Z = the piece's front. */
  piece(x: number, z: number, rotY = 0, y = 0): Piece {
    const m = new THREE.Matrix4().makeRotationY(rotY).setPosition(x, y, z);
    return new Piece(this, m);
  }

  /** Takes ownership of `geo` (part-local), bakes UV + colour and stores it in world space. */
  add(key: MatKey, geo: THREE.BufferGeometry, world: THREE.Matrix4, o: PartOpts, dims?: [number, number, number]): void {
    const g = geo;
    if (!g.index) {
      const n = g.attributes.position.count;
      const idx = new Uint32Array(n); for (let i = 0; i < n; i++) idx[i] = i;
      g.setIndex(new THREE.BufferAttribute(idx, 1));
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    const pos = g.attributes.position as THREE.BufferAttribute;
    const nor = g.attributes.normal as THREE.BufferAttribute;
    const count = pos.count;
    /* box-projected UVs in metres, grain along the chosen axis */
    if (!(o.keepUV && g.attributes.uv)) {
      const size = UV_SIZE[key] ?? [1, 1];
      let grain: number = o.grain ?? -1;
      if (grain < 0) {
        if (dims) grain = dims[0] >= dims[1] && dims[0] >= dims[2] ? 0 : dims[1] >= dims[2] ? 1 : 2;
        else grain = 1;
      }
      const uv = new Float32Array(count * 2);
      const ou = uvRand(); const ov = uvRand();
      const p = [0, 0, 0]; const n = [0, 0, 0];
      for (let i = 0; i < count; i++) {
        p[0] = pos.getX(i); p[1] = pos.getY(i); p[2] = pos.getZ(i);
        n[0] = Math.abs(nor.getX(i)); n[1] = Math.abs(nor.getY(i)); n[2] = Math.abs(nor.getZ(i));
        const a = n[0] >= n[1] && n[0] >= n[2] ? 0 : n[1] >= n[2] ? 1 : 2;
        let ua: number; let va: number;
        if (a !== grain) { ua = grain; va = 3 - a - grain; } else { ua = (a + 1) % 3; va = (a + 2) % 3; }
        uv[i * 2] = p[ua] / size[0] + ou;
        uv[i * 2 + 1] = p[va] / size[1] + ov;
      }
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    }
    for (const name of Object.keys(g.attributes)) {
      if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name);
    }
    g.applyMatrix4(world);
    tmpColor.setHex(o.c ?? 0xffffff);
    const mul = o.ao ?? 1;
    const col = new Float32Array(count * 3);
    const lit = key === 'glow' || key === 'glass';
    for (let i = 0; i < count; i++) {
      let f = mul;
      if (this.floorAO && !lit) {
        // cheap grounding: everything darkens toward the floor (no light bake on furniture)
        const t = Math.min(1, Math.max(0, pos.getY(i) / 0.34));
        f *= 0.6 + 0.4 * t * t * (3 - 2 * t);
      }
      col[i * 3] = tmpColor.r * f; col[i * 3 + 1] = tmpColor.g * f; col[i * 3 + 2] = tmpColor.b * f;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    let list = this.parts.get(key);
    if (!list) { list = []; this.parts.set(key, list); }
    list.push(g);
  }

  /** One mesh per material. */
  build(name: string): THREE.Group {
    const group = new THREE.Group();
    group.name = name;
    this.parts.forEach((list, key) => {
      const merged = list.length === 1 ? list[0] : mergeGeometries(list, false);
      if (!merged) return;
      if (list.length > 1) list.forEach((g) => g.dispose());
      const mesh = new THREE.Mesh(merged, this.fm.mats[key]);
      mesh.name = `${name}:${key}`;
      if (key === 'glass') mesh.renderOrder = 2;
      if (key === 'glow') mesh.userData.noExport = true;
      group.add(mesh);
    });
    this.parts.clear();
    return group;
  }
}

export class Piece {
  private readonly kit: Kit;
  readonly m: THREE.Matrix4;
  constructor(kit: Kit, m: THREE.Matrix4) { this.kit = kit; this.m = m; }

  private world(x: number, y: number, z: number, o: PartOpts): THREE.Matrix4 {
    tmpE.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0, 'YXZ');
    tmpQ.setFromEuler(tmpE);
    tmpM.compose(new THREE.Vector3(x, y, z), tmpQ, ONE);
    return new THREE.Matrix4().multiplyMatrices(this.m, tmpM);
  }

  /** A child frame (for sub-assemblies such as a door on a cabinet). */
  sub(x: number, y: number, z: number, rotY = 0): Piece {
    const local = new THREE.Matrix4().makeRotationY(rotY).setPosition(x, y, z);
    return new Piece(this.kit, new THREE.Matrix4().multiplyMatrices(this.m, local));
  }

  /** Rounded box centred at (x, y, z). */
  rbox(key: MatKey, w: number, h: number, d: number, x: number, y: number, z: number, o: PartOpts = {}): void {
    const r = Math.max(0.0005, Math.min(o.r ?? 0.006, Math.min(w, h, d) / 2 - 0.0005));
    this.kit.add(key, new RoundedBoxGeometry(w, h, d, o.seg ?? 1, r), this.world(x, y, z, o), o, [w, h, d]);
  }

  /** Sharp box (cheapest: 12 tris) for hidden / tiny parts. */
  box(key: MatKey, w: number, h: number, d: number, x: number, y: number, z: number, o: PartOpts = {}): void {
    this.kit.add(key, new THREE.BoxGeometry(w, h, d), this.world(x, y, z, o), o, [w, h, d]);
  }

  /** Cylinder / cone frustum, axis along local Y before rotation. */
  cyl(key: MatKey, rTop: number, rBot: number, h: number, x: number, y: number, z: number, o: PartOpts & { n?: number; open?: boolean } = {}): void {
    this.kit.add(key, new THREE.CylinderGeometry(rTop, rBot, h, o.n ?? 14, 1, o.open ?? false), this.world(x, y, z, o), { grain: 1, ...o });
  }

  /** Any geometry (ownership passes to the kit). */
  geo(key: MatKey, g: THREE.BufferGeometry, x: number, y: number, z: number, o: PartOpts = {}): void {
    this.kit.add(key, g, this.world(x, y, z, o), o);
  }

  /** A quad showing cell `i` of the 2x2 art atlas, facing local +Z. */
  art(i: number, w: number, h: number, x: number, y: number, z: number): void {
    const g = new THREE.PlaneGeometry(w, h);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    const u0 = (i % 2) * 0.5; const v0 = 1 - (Math.floor(i / 2) + 1) * 0.5;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, u0 + uv.getX(k) * 0.5, v0 + uv.getY(k) * 0.5);
    this.kit.add('art', g, this.world(x, y, z, {}), { keepUV: true });
  }
}

/* ------------------------------------------------------------------ */
/* Soft shapes                                                         */
/* ------------------------------------------------------------------ */
/** Rounded box with a displacement, re-welded so the result shades smoothly. */
function softBox(
  w: number, h: number, d: number, r: number, seg: number,
  disp?: (p: THREE.Vector3) => void,
): THREE.BufferGeometry {
  const g = new RoundedBoxGeometry(w, h, d, seg, Math.min(r, Math.min(w, h, d) / 2 - 0.001));
  if (disp) {
    const pos = g.attributes.position as THREE.BufferAttribute;
    const p = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i); disp(p); pos.setXYZ(i, p.x, p.y, p.z);
    }
  }
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  const welded = mergeVertices(g, 1e-4);
  g.dispose();
  welded.computeVertexNormals();
  return welded;
}

/** A pillow: thick in the middle, pinched to a seam at the edges. */
function pillowGeo(w: number, h: number, d: number): THREE.BufferGeometry {
  return softBox(w, h, d, h * 0.49, 3, (p) => {
    const u = Math.abs(p.x) / (w / 2); const v = Math.abs(p.z) / (d / 2);
    const e = Math.max(u, v);
    p.y *= 1 - 0.62 * e * e * e;
    // corners poke out a little, like a filled pillowcase
    const k = 1 + 0.05 * u * v;
    p.x *= k; p.z *= k;
  });
}

/** A duvet / blanket slab with soft wrinkles on top. */
function duvetGeo(w: number, h: number, d: number, seed: number): THREE.BufferGeometry {
  return softBox(w, h, d, Math.min(0.07, h * 0.48), 6, (p) => {
    if (p.y > 0) {
      const a = Math.sin(p.x * 6.1 + p.z * 2.7 + seed) * 0.011;
      const b = Math.sin(p.z * 9.3 - p.x * 3.4 + seed * 1.7) * 0.007;
      const c = Math.sin((p.x + p.z) * 15 + seed * 0.6) * 0.003;
      p.y += a + b + c;
    } else {
      // the hanging edge flares and ripples slightly
      const edge = Math.max(Math.abs(p.x) / (w / 2), Math.abs(p.z) / (d / 2));
      if (edge > 0.9) {
        const rip = Math.sin((p.x + p.z) * 13 + seed) * 0.006;
        p.x += Math.sign(p.x) * rip * (Math.abs(p.x) / (w / 2) > 0.9 ? 1 : 0);
        p.z += Math.sign(p.z) * rip * (Math.abs(p.z) / (d / 2) > 0.9 ? 1 : 0);
      }
    }
  });
}

/** Hanging cloth with vertical folds, facing local +Z; origin at top centre. */
function drapeGeo(w: number, h: number, folds: number, amp: number, seed: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, h, folds * 6, 5);
  g.translate(0, -h / 2, 0);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i); const y = pos.getY(i);
    const u = x / w + 0.5; const t = -y / h; // 0 top .. 1 hem
    const ph = u * Math.PI * 2 * folds + seed;
    const a = amp * (0.75 + 0.25 * t) * (1 + 0.25 * Math.sin(u * 5.3 + seed * 2));
    pos.setZ(i, Math.sin(ph) * a + Math.sin(ph * 2.3 + 1.1) * a * 0.22);
    pos.setX(i, x + Math.cos(ph) * a * 0.25 * t);
  }
  g.computeVertexNormals();
  return g;
}

/* ------------------------------------------------------------------ */
/* Palette                                                             */
/* ------------------------------------------------------------------ */
export const C = {
  oak: 0xdcbf95, oakDeep: 0xc7a273, walnut: 0x8d6646, walnutDark: 0x6a4a33,
  white: 0xf3efe6, cream: 0xece4d4, greige: 0xd6ccbb, sage: 0xaab5a0, taupe: 0xb7a791,
  linen: 0xe3d9c6, blush: 0xe3c0b0, teal: 0x6f9c98, mustard: 0xd9a94c, terracotta: 0xb86c4d,
  charcoal: 0x3a3d40, black: 0x16171a, steel: 0xc3c7ca, brass: 0xc9a25a, chrome: 0xe3e6e8,
  shade: 0xffdfae, bulb: 0xfff1d6,
};

/* ------------------------------------------------------------------ */
/* Furniture builders (local frame: origin on floor, +Z front)         */
/* ------------------------------------------------------------------ */
interface WardrobeOpts { w: number; d: number; h: number; color: number; handle?: number; doors?: number; carcass?: number }

/** Shaker-door wardrobe / tall cupboard. Footprint w x d centred on the origin. */
export function wardrobe(p: Piece, o: WardrobeOpts): void {
  const { w, d, h } = o;
  const side = o.carcass ?? o.color;
  const front = d / 2;
  const plinthH = 0.08;
  p.box('paint', w - 0.03, plinthH, d - 0.07, 0, plinthH / 2, -0.015, { c: side, ao: 0.55 });
  p.rbox('paint', w, h - plinthH - 0.03, d - 0.026, 0, plinthH + (h - plinthH - 0.03) / 2, -0.013, { c: side, r: 0.004 });
  p.rbox('paint', w + 0.024, 0.035, d + 0.012, 0, h - 0.0175, -0.004, { c: side, r: 0.008 });
  const n = o.doors ?? 2;
  const dh = h - plinthH - 0.05;
  const dy = plinthH + 0.008 + dh / 2;
  const dw = (w - 0.008) / n;
  // dark reveal behind the doors (reads as the gaps between leaves)
  p.box('paint', w - 0.01, dh + 0.004, 0.004, 0, dy, front - 0.012, { c: 0x2a2622 });
  for (let i = 0; i < n; i++) {
    const cx = -w / 2 + 0.004 + dw * (i + 0.5);
    const lw = dw - 0.005;
    const z = front - 0.001;
    const st = 0.07; // stile / rail width
    p.box('paint', lw - 0.01, dh - 0.01, 0.01, cx, dy, z - 0.006, { c: o.color, ao: 0.86 });
    p.rbox('paint', st, dh, 0.02, cx - lw / 2 + st / 2, dy, z, { c: o.color, r: 0.004 });
    p.rbox('paint', st, dh, 0.02, cx + lw / 2 - st / 2, dy, z, { c: o.color, r: 0.004 });
    const rw = lw - st * 2 + 0.004;
    const top = dy + dh / 2; const bot = dy - dh / 2;
    const mid = bot + dh * 0.36;
    p.rbox('paint', rw, st, 0.02, cx, top - st / 2, z, { c: o.color, r: 0.004 });
    p.rbox('paint', rw, st + 0.02, 0.02, cx, bot + (st + 0.02) / 2, z, { c: o.color, r: 0.004 });
    p.rbox('paint', rw, st, 0.02, cx, mid, z, { c: o.color, r: 0.004 });
    // handle on the meeting edge
    const inner = n === 1 ? 1 : i < n / 2 ? 1 : -1;
    const hx = cx + inner * (lw / 2 - st / 2);
    const hc = o.handle ?? C.black;
    p.cyl('metal', 0.006, 0.006, 0.26, hx, 1.08, z + 0.036, { c: hc, n: 8 });
    [-0.1, 0.1].forEach((oy) => p.cyl('metal', 0.005, 0.005, 0.03, hx, 1.08 + oy, z + 0.022, { c: hc, n: 6, rx: Math.PI / 2 }));
  }
}

interface DoorLeafOpts { w: number; h: number; wood: number; panel: number; metal?: number; handleSide?: 1 | -1 }

/**
 * Two-panel interior door leaf with lever handles on both faces.
 * Local frame: hinge edge at x = 0, leaf extends to +X, thickness along Z.
 */
export function doorLeaf(p: Piece, o: DoorLeafOpts): void {
  const { w, h } = o;
  const t = 0.036;
  p.box('wood', w - 0.012, h - 0.012, t - 0.012, w / 2, h / 2 + 0.008, 0, { c: o.panel, grain: 1, ao: 0.92 });
  const st = 0.105;
  const railY = [h - st / 2, 0.98, 0.11];
  const railH = [st, 0.13, 0.2];
  // stiles + rails run through the full thickness: one part each, both faces
  p.rbox('wood', st, h, t, st / 2, h / 2 + 0.008, 0, { c: o.wood, r: 0.004 });
  p.rbox('wood', st, h, t, w - st / 2, h / 2 + 0.008, 0, { c: o.wood, r: 0.004 });
  railY.forEach((ry, i) => p.rbox('wood', w - st * 2 + 0.004, railH[i], t, w / 2, ry + 0.008, 0, { c: o.wood, r: 0.004 }));
  // lever handles (both faces) + rosettes + keyhole plates
  const mc = o.metal ?? C.steel;
  const hx = w - 0.065;
  [1, -1].forEach((s) => {
    p.cyl('metal', 0.026, 0.026, 0.008, hx, 1.03, s * (t / 2 + 0.004), { c: mc, n: 14, rx: Math.PI / 2 });
    p.cyl('metal', 0.009, 0.009, 0.045, hx, 1.03, s * (t / 2 + 0.026), { c: mc, n: 8, rx: Math.PI / 2 });
    p.rbox('metal', 0.125, 0.018, 0.014, hx - 0.055, 1.03, s * (t / 2 + 0.046), { c: mc, r: 0.006 });
    p.cyl('metal', 0.02, 0.02, 0.006, hx, 0.93, s * (t / 2 + 0.003), { c: mc, n: 12, rx: Math.PI / 2 });
  });
  // hinge knuckles
  [0.22, 1.05, 1.86].forEach((hy) => p.cyl('metal', 0.008, 0.008, 0.09, -0.004, hy, 0, { c: mc, n: 8 }));
}

/** Kids' bunk bed. Local frame: head wall at z = 0, bed runs to z = L, width W centred on x. */
export function bunkBed(p: Piece, L: number, W: number): void {
  const wood = C.oak;
  const post = 0.07;
  const H = 1.62;
  const xs = [-W / 2 + post / 2, W / 2 - post / 2];
  const zs = [post / 2 + 0.005, L - post / 2];
  xs.forEach((x) => zs.forEach((z) => p.rbox('wood', post, H, post, x, H / 2, z, { c: wood, r: 0.012 })));
  const deck = [0.3, 1.12]; // top of each bed base
  deck.forEach((dy, level) => {
    // long side rails + end rails
    xs.forEach((x) => p.rbox('wood', 0.032, 0.16, L - post, x, dy - 0.03, L / 2, { c: wood, r: 0.008 }));
    zs.forEach((z) => p.rbox('wood', W - post, 0.16, 0.032, 0, dy - 0.03, z, { c: wood, r: 0.008 }));
    p.box('wood', W - 0.08, 0.02, L - 0.1, 0, dy - 0.02, L / 2, { c: C.oakDeep, ao: 0.7 });
    // mattress + fitted sheet
    const mh = 0.17;
    p.geo('fabric', softBox(W - 0.1, mh, L - 0.12, 0.05, 2), 0, dy + mh / 2 - 0.02, L / 2, { c: 0xf4f0e8 });
    const top = dy + mh - 0.02;
    // duvet (leaves the pillow end free) + folded-back band
    const dc = level === 0 ? C.mustard : C.teal;
    const dl = L * 0.66;
    p.geo('fabric', duvetGeo(W - 0.07, 0.085, dl, 3 + level * 5), 0, top + 0.03, L - 0.09 - dl / 2, { c: dc });
    p.geo('fabric', softBox(W - 0.06, 0.05, 0.2, 0.024, 2), 0, top + 0.068, L - 0.09 - dl + 0.11, { c: 0xf6f1e6 });
    // pillow
    p.geo('fabric', pillowGeo(0.56, 0.14, 0.36), 0.02, top + 0.06, 0.3, { c: 0xfbf7ee, ry: level === 0 ? 0.08 : -0.06, rx: 0.1 });
    if (level === 0) p.geo('fabric', pillowGeo(0.34, 0.11, 0.3), -0.18, top + 0.14, 0.42, { c: C.teal, ry: 0.5, rx: 0.5 });
  });
  // head / foot boards: horizontal slats
  zs.forEach((z, zi) => {
    [0.48, 0.66].forEach((y) => p.rbox('wood', W - post, 0.09, 0.024, 0, y, z, { c: wood, r: 0.008 }));
    const hi = zi === 0 ? [1.3, 1.47] : [1.3];
    hi.forEach((y) => p.rbox('wood', W - post, 0.09, 0.024, 0, y, z, { c: wood, r: 0.008 }));
  });
  // upper guard rails (long sides); the +X side leaves the ladder gap at the foot
  p.rbox('wood', 0.026, 0.08, L - post, xs[0], 1.4, L / 2, { c: wood, r: 0.008 });
  p.rbox('wood', 0.026, 0.08, L - post - 0.5, xs[1], 1.4, (L - 0.5) / 2, { c: wood, r: 0.008 });
  // ladder on the foot board (inside the footprint)
  const lz = L - post / 2;
  [-0.02, 0.4].forEach((x) => p.rbox('wood', 0.04, 1.5, 0.04, x - W / 2 + 0.4, 0.75, lz + 0.0, { c: wood, r: 0.008 }));
  [0.3, 0.58, 0.86, 1.14].forEach((y) => p.rbox('wood', 0.42, 0.035, 0.05, -W / 2 + 0.59, y, lz, { c: C.oakDeep, r: 0.008 }));
}

/** Upholstered double bed. Local frame: head wall at z = 0, runs to z = L, width W. */
export function doubleBed(p: Piece, L: number, W: number): void {
  const up = C.taupe;
  // headboard: three channel-tufted panels
  const hbH = 1.12; const hbT = 0.09;
  for (let i = 0; i < 3; i++) {
    const pw = (W - 0.02) / 3;
    p.geo('fabric', softBox(pw - 0.006, hbH - 0.2, hbT, 0.04, 2), -W / 2 + 0.01 + pw * (i + 0.5), 0.2 + (hbH - 0.2) / 2, hbT / 2 + 0.004, { c: up });
  }
  // upholstered base
  const baseTop = 0.3;
  p.geo('fabric', softBox(W, 0.22, L - hbT, 0.035, 2), 0, baseTop - 0.11, hbT + (L - hbT) / 2, { c: up });
  [[-1, 0.16], [1, 0.16], [-1, L - 0.1], [1, L - 0.1]].forEach(([sx, z]) => {
    p.cyl('wood', 0.028, 0.02, 0.085, sx * (W / 2 - 0.09), 0.0425, z, { c: C.walnutDark, n: 10 });
  });
  // mattress
  const mW = W - 0.07; const mL = L - hbT - 0.06; const mh = 0.25;
  const mz = hbT + 0.02 + mL / 2;
  p.geo('fabric', softBox(mW, mh, mL, 0.06, 2), 0, baseTop + mh / 2 - 0.02, mz, { c: 0xf5f1e9 });
  const top = baseTop + mh - 0.02;
  // duvet with a turned-down sheet band, throw across the foot
  const dl = mL * 0.72;
  const dz = hbT + 0.02 + mL - dl / 2 + 0.02;
  p.geo('fabric', duvetGeo(mW + 0.1, 0.15, dl, 1.3), 0, top - 0.02, dz, { c: 0xf1ebdf });
  p.geo('fabric', softBox(mW + 0.08, 0.06, 0.26, 0.028, 3), 0, top + 0.055, dz - dl / 2 + 0.12, { c: 0xfaf6ee });
  p.geo('fabric', duvetGeo(mW + 0.14, 0.045, 0.4, 4.2), 0, top + 0.05, hbT + mL - 0.34, { c: 0xa9694f });
  // pillows: two sleeping + two euro shams + one accent
  [-1, 1].forEach((s) => {
    p.geo('fabric', pillowGeo(0.66, 0.17, 0.42), s * mW * 0.25, top + 0.075, hbT + 0.33, { c: 0xfbf8f0, rx: 0.22, ry: s * 0.04 });
    p.geo('fabric', pillowGeo(0.56, 0.16, 0.5), s * mW * 0.26, top + 0.23, hbT + 0.15, { c: C.sage, rx: 1.12, ry: s * 0.05 });
  });
  p.geo('fabric', pillowGeo(0.46, 0.13, 0.28), 0.03, top + 0.13, hbT + 0.56, { c: C.terracotta, rx: 0.6, ry: 0.12 });
}

/** Solid-oak dining table (top at `h`). */
export function diningTable(p: Piece, w: number, d: number, h: number): void {
  p.rbox('wood', w, 0.04, d, 0, h - 0.02, 0, { c: C.oak, r: 0.012, seg: 2 });
  p.rbox('wood', w - 0.2, 0.07, 0.022, 0, h - 0.075, d / 2 - 0.09, { c: C.oakDeep });
  p.rbox('wood', w - 0.2, 0.07, 0.022, 0, h - 0.075, -d / 2 + 0.09, { c: C.oakDeep });
  p.rbox('wood', 0.022, 0.07, d - 0.2, w / 2 - 0.09, h - 0.075, 0, { c: C.oakDeep });
  p.rbox('wood', 0.022, 0.07, d - 0.2, -w / 2 + 0.09, h - 0.075, 0, { c: C.oakDeep });
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
    const g = new THREE.CylinderGeometry(0.03, 0.021, h - 0.04, 10);
    p.geo('wood', g, sx * (w / 2 - 0.08), (h - 0.04) / 2, sz * (d / 2 - 0.08), { c: C.oak, grain: 1, rz: -sx * 0.03, rx: sz * 0.03 });
  });
}

/** Tall fridge-freezer in brushed steel. Footprint w x d, front at +d/2. */
export function fridge(p: Piece, w: number, d: number, h: number): void {
  p.rbox('metal', w, h - 0.02, d - 0.05, 0, 0.02 + (h - 0.02) / 2, -0.025, { c: 0x9da2a6, r: 0.012 });
  p.box('paint', w - 0.06, 0.05, d - 0.1, 0, 0.025, 0, { c: C.black });
  const z = d / 2 - 0.027;
  const split = h * 0.36;
  p.rbox('metal', w - 0.006, split - 0.035, 0.05, 0, 0.03 + (split - 0.035) / 2, z, { c: C.steel, r: 0.012 });
  p.rbox('metal', w - 0.006, h - split - 0.012, 0.05, 0, split + 0.004 + (h - split - 0.012) / 2, z, { c: C.steel, r: 0.012 });
  [[split + 0.12, 0.5], [split - 0.3, 0.26]].forEach(([y0, len]) => {
    p.cyl('metal', 0.011, 0.011, len, -w / 2 + 0.07, y0 + len / 2, z + 0.055, { c: C.chrome, n: 10 });
    [0.03, len - 0.03].forEach((oy) => p.cyl('metal', 0.007, 0.007, 0.035, -w / 2 + 0.07, y0 + oy, z + 0.04, { c: C.chrome, n: 6, rx: Math.PI / 2 }));
  });
}

/**
 * The kitchen run on the north wall (world frame, fronts face +Z at z = -4.0).
 * Base modules x -1.1..3.14 (cabinet, cabinet, sink, oven, drawers), wall
 * cabinets either side of the window, chimney hood over the hob.
 */
export function kitchenRun(kit: Kit): void {
  const p = kit.piece(0, 0, 0);
  const front = C.cream; const carc = 0xe6dece;
  const x0 = -1.1; const x1 = 3.14;
  const zBack = -4.92; const zFront = -4.02;
  const depth = zFront - zBack; const zc = (zFront + zBack) / 2;
  // recessed plinth + carcass
  p.box('paint', x1 - x0 - 0.02, 0.1, depth - 0.07, (x0 + x1) / 2, 0.05, zc - 0.035, { c: 0x4a443c, ao: 0.6 });
  p.box('paint', x1 - x0, 0.8, depth - 0.02, (x0 + x1) / 2, 0.5, zc - 0.01, { c: carc });
  const mods: { c: number; kind: 'door2' | 'sink' | 'oven' | 'drawers' }[] = [
    { c: -0.67, kind: 'door2' }, { c: 0.19, kind: 'door2' }, { c: 1.02, kind: 'sink' }, { c: 1.85, kind: 'oven' }, { c: 2.71, kind: 'drawers' },
  ];
  const mw = 0.848;
  const fz = zFront + 0.009;
  const y0 = 0.105; const y1 = 0.895;
  // dark reveal behind all fronts
  p.box('paint', x1 - x0 - 0.008, y1 - y0, 0.004, (x0 + x1) / 2, (y0 + y1) / 2, zFront - 0.001, { c: 0x25211d });
  const shaker = (cx: number, cy: number, w: number, h: number, z: number, col: number) => {
    const st = 0.055;
    p.box('paint', w - 0.02, h - 0.02, 0.008, cx, cy, z - 0.005, { c: col, ao: 0.9 });
    p.rbox('paint', st, h, 0.018, cx - w / 2 + st / 2, cy, z, { c: col, r: 0.003 });
    p.rbox('paint', st, h, 0.018, cx + w / 2 - st / 2, cy, z, { c: col, r: 0.003 });
    p.rbox('paint', w - st * 2 + 0.004, st, 0.018, cx, cy + h / 2 - st / 2, z, { c: col, r: 0.003 });
    p.rbox('paint', w - st * 2 + 0.004, st, 0.018, cx, cy - h / 2 + st / 2, z, { c: col, r: 0.003 });
  };
  const knob = (x: number, y: number, z: number) => {
    p.cyl('metal', 0.013, 0.01, 0.022, x, y, z + 0.02, { c: C.brass, n: 10, rx: Math.PI / 2 });
  };
  const bar = (x: number, y: number, z: number, len: number) => {
    p.cyl('metal', 0.006, 0.006, len, x, y, z + 0.03, { c: C.brass, n: 8, rz: Math.PI / 2 });
    [-1, 1].forEach((s) => p.cyl('metal', 0.005, 0.005, 0.026, x + s * (len / 2 - 0.02), y, z + 0.018, { c: C.brass, n: 6, rx: Math.PI / 2 }));
  };
  mods.forEach(({ c, kind }) => {
    if (kind === 'door2' || kind === 'sink') {
      const dw = mw / 2 - 0.003;
      [-1, 1].forEach((s) => {
        shaker(c + s * (dw / 2 + 0.0015), (y0 + y1) / 2, dw, y1 - y0 - 0.006, fz, front);
        knob(c + s * 0.045, y1 - 0.12, fz);
      });
    } else if (kind === 'drawers') {
      const hs = [0.2, 0.28, 0.3];
      let y = y1;
      hs.forEach((dh) => {
        shaker(c, y - dh / 2, mw - 0.004, dh - 0.006, fz, front);
        bar(c, y - dh / 2, fz, 0.2);
        y -= dh;
      });
    } else {
      // built-in oven: black glass door, steel frame, handle bar, control strip
      p.rbox('metal', mw - 0.004, y1 - y0 - 0.004, 0.02, c, (y0 + y1) / 2, fz - 0.002, { c: C.steel, r: 0.004 });
      p.rbox('gloss', mw - 0.1, 0.46, 0.012, c, 0.4, fz + 0.008, { c: 0x0b0c0e, r: 0.005 });
      p.rbox('gloss', mw - 0.06, 0.09, 0.012, c, 0.8, fz + 0.008, { c: 0x0b0c0e, r: 0.005 });
      p.cyl('metal', 0.009, 0.009, mw - 0.16, c, 0.68, fz + 0.045, { c: C.chrome, n: 8, rz: Math.PI / 2 });
      [-1, 1].forEach((s) => p.cyl('metal', 0.006, 0.006, 0.04, c + s * (mw / 2 - 0.11), 0.68, fz + 0.028, { c: C.chrome, n: 6, rx: Math.PI / 2 }));
      [-0.27, -0.16, 0.16, 0.27].forEach((ox) => p.cyl('metal', 0.016, 0.016, 0.02, c + ox, 0.8, fz + 0.022, { c: C.steel, n: 10, rx: Math.PI / 2 }));
      p.box('glow', 0.1, 0.022, 0.002, c, 0.8, fz + 0.0155, { c: 0x7fe0c9 });
    }
  });
  // glass hob on the worktop (worktop top = 0.95, built by House3D in marble)
  p.rbox('gloss', 0.6, 0.008, 0.5, 1.85, 0.954, -4.45, { c: 0x0a0b0d, r: 0.003 });
  [[-0.15, -0.11, 0.09], [0.15, -0.11, 0.075], [-0.15, 0.12, 0.075], [0.15, 0.12, 0.09]].forEach(([ox, oz, r]) => {
    p.geo('metal', new THREE.TorusGeometry(r, 0.0025, 4, 20), 1.85 + ox, 0.959, -4.45 + oz, { c: 0x6a6e72, rx: Math.PI / 2 });
  });
  // wall cabinets (window over the sink stays clear) — flat oak with a finger rail
  const uy0 = 1.47; const uy1 = 2.27; const ud = 0.36;
  const uz = zBack + ud / 2;
  const upper = (ux0: number, ux1: number) => {
    const cx = (ux0 + ux1) / 2; const w = ux1 - ux0;
    p.rbox('paint', w, uy1 - uy0, ud - 0.02, cx, (uy0 + uy1) / 2, uz - 0.01, { c: carc, r: 0.004 });
    const n = Math.max(1, Math.round(w / 0.45));
    const dw = w / n;
    p.box('paint', w - 0.006, uy1 - uy0 - 0.006, 0.004, cx, (uy0 + uy1) / 2, zBack + ud - 0.019, { c: 0x25211d });
    for (let i = 0; i < n; i++) {
      const dx = ux0 + dw * (i + 0.5);
      shaker(dx, (uy0 + uy1) / 2, dw - 0.005, uy1 - uy0 - 0.008, zBack + ud - 0.008, front);
      knob(dx + (i % 2 === 0 ? 1 : -1) * (dw / 2 - 0.045), uy0 + 0.1, zBack + ud - 0.008);
    }
    // warm under-cabinet light strip
    p.box('glow', w - 0.08, 0.008, 0.03, cx, uy0 - 0.004, zBack + ud - 0.09, { c: C.bulb });
  };
  upper(-1.1, 0.42);
  upper(2.28, 3.14);
  // chimney hood
  p.rbox('metal', 0.82, 0.07, 0.48, 1.85, 1.6, zBack + 0.25, { c: C.steel, r: 0.008 });
  p.rbox('metal', 0.3, 0.92, 0.26, 1.85, 2.1, zBack + 0.14, { c: C.steel, r: 0.006 });
  p.box('gloss', 0.72, 0.006, 0.38, 1.85, 1.563, zBack + 0.25, { c: 0x1a1c1f });
  p.box('glow', 0.12, 0.004, 0.05, 1.62, 1.559, zBack + 0.3, { c: C.bulb });
  p.box('glow', 0.12, 0.004, 0.05, 2.08, 1.559, zBack + 0.3, { c: C.bulb });
  // microwave on the drawer unit's worktop
  p.rbox('metal', 0.46, 0.27, 0.34, 2.74, 0.95 + 0.135, -4.6, { c: C.steel, r: 0.012 });
  p.rbox('gloss', 0.3, 0.2, 0.01, 2.68, 0.95 + 0.135, -4.426, { c: 0x0b0c0e, r: 0.006 });
  p.cyl('metal', 0.006, 0.006, 0.18, 2.86, 0.95 + 0.135, -4.415, { c: C.chrome, n: 8 });
  p.box('glow', 0.05, 0.016, 0.002, 2.925, 0.95 + 0.2, -4.428, { c: 0x7fe0c9 });
}

/** Built-in bathtub with a rim, mixer and a glass screen. Local: back wall at z = -d/2. */
export function bathtub(p: Piece, w: number, d: number): void {
  const h = 0.56; const rim = 0.075;
  const white = 0xf8f7f3;
  // apron walls (rounded on top) + basin floor: the inside faces form the basin
  p.rbox('ceramic', w, h, rim, 0, h / 2, d / 2 - rim / 2, { c: white, r: 0.022, seg: 2 });
  p.rbox('ceramic', w, h, rim, 0, h / 2, -d / 2 + rim / 2, { c: white, r: 0.022, seg: 2 });
  p.rbox('ceramic', rim, h, d - rim, -w / 2 + rim / 2, h / 2, 0, { c: white, r: 0.022, seg: 2 });
  p.rbox('ceramic', rim, h, d - rim, w / 2 - rim / 2, h / 2, 0, { c: white, r: 0.022, seg: 2 });
  p.box('ceramic', w - rim, 0.02, d - rim, 0, 0.14, 0, { c: 0xdfe3e2 });
  // sloped inner ends so the basin does not read as a box
  p.box('ceramic', 0.02, h - 0.12, d - rim * 2, -w / 2 + rim + 0.07, h / 2 + 0.03, 0, { c: 0xeef0ee, rz: 0.28 });
  p.box('ceramic', 0.02, h - 0.12, d - rim * 2, w / 2 - rim - 0.07, h / 2 + 0.03, 0, { c: 0xeef0ee, rz: -0.28 });
  p.cyl('metal', 0.022, 0.022, 0.004, 0.42, 0.152, 0, { c: C.chrome, n: 12 });
  // wall mixer + spout + hand shower on a riser rail
  const bz = -d / 2 + 0.012;
  p.rbox('metal', 0.16, 0.05, 0.035, 0.42, 0.78, bz + 0.03, { c: C.chrome, r: 0.014 });
  p.cyl('metal', 0.011, 0.011, 0.16, 0.42, 0.75, bz + 0.1, { c: C.chrome, n: 8, rx: Math.PI / 2 });
  [-1, 1].forEach((s) => p.cyl('metal', 0.02, 0.02, 0.035, 0.42 + s * 0.1, 0.78, bz + 0.03, { c: C.chrome, n: 10, rz: Math.PI / 2 }));
  p.cyl('metal', 0.009, 0.009, 0.72, 0.6, 1.5, bz + 0.035, { c: C.chrome, n: 8 });
  p.cyl('metal', 0.05, 0.05, 0.012, 0.6, 1.83, bz + 0.1, { c: C.chrome, n: 14, rx: Math.PI / 2.6 });
  p.cyl('metal', 0.008, 0.008, 0.1, 0.6, 1.82, bz + 0.055, { c: C.chrome, n: 6, rx: Math.PI / 2 });
  // frameless glass screen on the rim
  p.box('glass', 0.008, 1.35, d * 0.02 + 0.6, 0.02, h + 0.675, d / 2 - 0.31, { c: 0xffffff });
  p.box('metal', 0.014, 1.35, 0.014, 0.02, h + 0.675, d / 2 - 0.612, { c: C.chrome });
}

/** Close-coupled toilet. Local: wall at z = -d/2, bowl toward +Z. */
export function toilet(p: Piece, d: number): void {
  const white = 0xf8f7f3;
  const zb = -d / 2;
  p.rbox('ceramic', 0.38, 0.36, 0.17, 0, 0.6, zb + 0.095, { c: white, r: 0.03, seg: 2 });
  p.rbox('ceramic', 0.4, 0.03, 0.19, 0, 0.795, zb + 0.095, { c: white, r: 0.012 });
  p.cyl('metal', 0.022, 0.022, 0.01, 0, 0.815, zb + 0.095, { c: C.chrome, n: 12 });
  // pedestal + bowl (lathe, stretched front-to-back)
  const prof = [[0.1, 0], [0.115, 0.03], [0.1, 0.12], [0.11, 0.24], [0.17, 0.33], [0.19, 0.385], [0.185, 0.4]].map(([r, y]) => new THREE.Vector2(r, y));
  const bowl = new THREE.LatheGeometry(prof, 18);
  bowl.scale(0.98, 1, 1.42);
  p.geo('ceramic', bowl, 0, 0, zb + 0.44, { c: white });
  // seat + lid (flattened discs)
  const seat = new THREE.CylinderGeometry(0.195, 0.195, 0.022, 20);
  seat.scale(0.98, 1, 1.42);
  p.geo('ceramic', seat, 0, 0.411, zb + 0.44, { c: 0xfdfcf9 });
  const lid = new THREE.CylinderGeometry(0.19, 0.19, 0.016, 20);
  lid.scale(0.98, 1, 1.4);
  p.geo('ceramic', lid, 0, 0.43, zb + 0.44, { c: 0xfdfcf9 });
  p.rbox('ceramic', 0.3, 0.2, 0.1, 0, 0.3, zb + 0.2, { c: white, r: 0.03 });
}

/** Floating oak vanity with a counter basin, mixer, round backlit mirror. Local: wall at z = -d/2. */
export function vanity(p: Piece, w: number, d: number): void {
  const zb = -d / 2;
  const top = 0.86;
  p.rbox('wood', w, 0.4, d - 0.03, 0, top - 0.24, 0.0, { c: C.oak, r: 0.006, grain: 0 });
  p.box('paint', w - 0.01, 0.006, 0.004, 0, top - 0.24, d / 2 - 0.014, { c: 0x2a2622 });
  p.rbox('wood', w - 0.008, 0.192, 0.016, 0, top - 0.142, d / 2 - 0.008, { c: C.oakDeep, r: 0.003, grain: 0 });
  p.rbox('wood', w - 0.008, 0.192, 0.016, 0, top - 0.34, d / 2 - 0.008, { c: C.oakDeep, r: 0.003, grain: 0 });
  [top - 0.142, top - 0.34].forEach((y) => p.rbox('metal', 0.16, 0.012, 0.012, 0, y + 0.06, d / 2 + 0.012, { c: C.black, r: 0.004 }));
  // stone top + vessel basin
  p.rbox('ceramic', w + 0.01, 0.03, d, 0, top - 0.015, 0, { c: 0xf2f0ea, r: 0.006 });
  const prof = [[0.05, 0], [0.15, 0.02], [0.185, 0.07], [0.19, 0.105], [0.175, 0.105], [0.16, 0.06], [0.04, 0.03]].map(([r, y]) => new THREE.Vector2(r, y));
  const basin = new THREE.LatheGeometry(prof, 20);
  basin.scale(1.25, 1, 0.92);
  p.geo('ceramic', basin, 0, top, 0.02, { c: 0xfbfaf6 });
  // tall mixer
  p.cyl('metal', 0.014, 0.016, 0.24, 0, top + 0.12, zb + 0.055, { c: C.chrome, n: 10 });
  p.cyl('metal', 0.01, 0.01, 0.13, 0, top + 0.225, zb + 0.11, { c: C.chrome, n: 8, rx: Math.PI / 2 });
  p.rbox('metal', 0.012, 0.012, 0.06, 0.03, top + 0.2, zb + 0.055, { c: C.chrome, r: 0.004, ry: 0.5 });
  // mirror with a warm halo
  p.cyl('glow', 0.335, 0.335, 0.012, 0, 1.52, zb + 0.014, { c: C.bulb, n: 32, rx: Math.PI / 2 });
  p.cyl('metal', 0.31, 0.31, 0.02, 0, 1.52, zb + 0.026, { c: C.black, n: 32, rx: Math.PI / 2 });
  p.cyl('gloss', 0.298, 0.298, 0.006, 0, 1.52, zb + 0.036, { c: 0xe9f0f0, n: 32, rx: Math.PI / 2 });
}

/** Front-loading washing machine. Footprint w x w, front at +w/2. */
export function washingMachine(p: Piece, w: number): void {
  const h = 0.85;
  p.rbox('paint', w, h - 0.02, w - 0.02, 0, 0.02 + (h - 0.02) / 2, -0.01, { c: 0xf2f2f0, r: 0.014 });
  p.box('paint', w - 0.05, 0.04, w - 0.08, 0, 0.02, 0, { c: C.black });
  const z = w / 2 - 0.012;
  p.cyl('metal', 0.215, 0.215, 0.022, 0, 0.42, z, { c: C.chrome, n: 28, rx: Math.PI / 2 });
  p.cyl('gloss', 0.17, 0.17, 0.03, 0, 0.42, z + 0.003, { c: 0x10161c, n: 28, rx: Math.PI / 2 });
  p.rbox('paint', w - 0.02, 0.11, 0.01, 0, h - 0.075, z - 0.004, { c: 0xe4e4e1, r: 0.004 });
  p.cyl('metal', 0.032, 0.032, 0.02, w / 2 - 0.12, h - 0.075, z + 0.008, { c: C.steel, n: 16, rx: Math.PI / 2 });
  p.box('gloss', 0.13, 0.04, 0.004, -0.02, h - 0.075, z + 0.003, { c: 0x10161c });
  p.box('glow', 0.05, 0.012, 0.002, -0.02, h - 0.075, z + 0.006, { c: 0x7fe0c9 });
  p.rbox('paint', 0.16, 0.06, 0.006, -w / 2 + 0.12, h - 0.075, z + 0.002, { c: 0xdadad6, r: 0.003 });
}

/** Mirrored wall cabinet. Local: wall at z = 0, front toward +Z; y = bottom. */
export function mirrorCabinet(p: Piece, w: number, h: number, d: number): void {
  p.rbox('paint', w, h, d, 0, h / 2, d / 2, { c: C.white, r: 0.005 });
  [-1, 1].forEach((s) => {
    p.box('gloss', w / 2 - 0.012, h - 0.02, 0.005, s * w / 4, h / 2, d + 0.003, { c: 0xe9f0f0 });
  });
  p.box('paint', 0.004, h - 0.02, 0.006, 0, h / 2, d + 0.003, { c: 0x2a2622 });
}

/** Task chair: upholstered seat + back on a five-star base. Front = +Z. */
export function deskChair(p: Piece, color: number): void {
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    p.rbox('metal', 0.035, 0.03, 0.29, Math.sin(a) * 0.145, 0.06, Math.cos(a) * 0.145, { c: C.black, r: 0.01, ry: a });
    p.cyl('metal', 0.025, 0.025, 0.03, Math.sin(a) * 0.28, 0.027, Math.cos(a) * 0.28, { c: C.black, n: 8, rz: Math.PI / 2, ry: a });
  }
  p.cyl('metal', 0.024, 0.03, 0.34, 0, 0.24, 0, { c: C.chrome, n: 10 });
  p.geo('fabric', softBox(0.47, 0.085, 0.45, 0.04, 2), 0, 0.455, 0, { c: color });
  p.box('paint', 0.36, 0.02, 0.34, 0, 0.405, 0, { c: C.black });
  p.rbox('metal', 0.05, 0.36, 0.02, 0, 0.6, -0.235, { c: C.black, r: 0.008, rx: -0.12 });
  p.geo('fabric', softBox(0.44, 0.46, 0.07, 0.034, 2, (v) => { v.z -= v.x * v.x * 0.5; }), 0, 0.82, -0.225, { c: color, rx: -0.1 });
}

/** Flat monitor on a foot. Screen faces +Z. */
export function monitor(p: Piece): void {
  p.rbox('metal', 0.22, 0.012, 0.16, 0, 0.006, -0.02, { c: C.black, r: 0.004 });
  p.rbox('metal', 0.035, 0.14, 0.02, 0, 0.08, -0.04, { c: C.black, r: 0.006 });
  p.rbox('paint', 0.58, 0.345, 0.022, 0, 0.3, -0.02, { c: 0x17181b, r: 0.008 });
  p.box('gloss', 0.562, 0.322, 0.002, 0, 0.303, -0.0085, { c: 0x0a0d12 });
}

/** Table lamp: ceramic body, brass neck, glowing drum shade. Returns the shade centre height. */
export function tableLamp(p: Piece, body: number, s = 1): number {
  const prof = [[0.045, 0], [0.07, 0.015], [0.085, 0.07], [0.07, 0.14], [0.035, 0.19], [0.022, 0.21]].map(([r, y]) => new THREE.Vector2(r * s, y * s));
  p.geo('ceramic', new THREE.LatheGeometry(prof, 16), 0, 0, 0, { c: body });
  p.cyl('metal', 0.008 * s, 0.008 * s, 0.1 * s, 0, 0.255 * s, 0, { c: C.brass, n: 8 });
  p.cyl('glow', 0.085 * s, 0.115 * s, 0.17 * s, 0, 0.375 * s, 0, { c: C.shade, n: 20, open: true });
  p.cyl('glow', 0.085 * s, 0.085 * s, 0.002, 0, 0.459 * s, 0, { c: 0xfff6e4, n: 20 });
  return 0.375 * s;
}

/** Slim floor lamp (the shade is added by houseDecor in the living room). */
export function floorLamp(p: Piece, h: number): void {
  p.cyl('metal', 0.13, 0.14, 0.018, 0, 0.009, 0, { c: C.black, n: 20 });
  p.cyl('metal', 0.009, 0.009, h, 0, h / 2, 0, { c: C.black, n: 8 });
}

/** Wall sconce: brass arm + glowing opal globe. Local: wall at z = 0, y = centre. */
export function sconce(p: Piece): void {
  p.cyl('metal', 0.045, 0.045, 0.012, 0, 0, 0.006, { c: C.brass, n: 14, rx: Math.PI / 2 });
  p.cyl('metal', 0.007, 0.007, 0.1, 0, 0, 0.055, { c: C.brass, n: 8, rx: Math.PI / 2 });
  p.geo('glow', new THREE.SphereGeometry(0.065, 14, 10), 0, 0.02, 0.11, { c: C.shade });
}

/** Curtain pair on a rod. Local: wall at z = 0, facing +Z, x centred on the window; y = rod height. */
export function curtains(p: Piece, winW: number, drop: number, color: number, seed: number, sides: number[] = [-1, 1], rodColor = C.black): void {
  const rodW = winW + 0.56;
  p.cyl('metal', 0.011, 0.011, rodW, 0, 0, 0.07, { c: rodColor, n: 8, rz: Math.PI / 2 });
  [-1, 1].forEach((s) => {
    p.cyl('metal', 0.02, 0.02, 0.03, s * (rodW / 2 + 0.01), 0, 0.07, { c: rodColor, n: 8, rz: Math.PI / 2 });
    p.cyl('metal', 0.006, 0.006, 0.07, s * (rodW / 2 - 0.05), 0, 0.035, { c: rodColor, n: 6, rx: Math.PI / 2 });
  });
  sides.forEach((s) => {
    const pw = winW * 0.36;
    p.geo('fabric', drapeGeo(pw, drop, 5, 0.03, seed + s), s * (winW / 2 + 0.06), -0.012, 0.075, { c: color });
  });
}

/** Framed art (atlas cell `i`) with a mat. Local: wall at z = 0; (x, y) = centre. */
export function framedArt(p: Piece, i: number, w: number, h: number, x: number, y: number, frame: number): void {
  const fw = 0.022;
  p.box('paint', w, h, 0.012, x, y, 0.006, { c: 0xf4efe6 });
  p.art(i, w - 0.004, h - 0.004, x, y, 0.0125);
  p.rbox('wood', w + fw * 2, fw, 0.03, x, y + h / 2 + fw / 2, 0.015, { c: frame, r: 0.004 });
  p.rbox('wood', w + fw * 2, fw, 0.03, x, y - h / 2 - fw / 2, 0.015, { c: frame, r: 0.004 });
  p.rbox('wood', fw, h, 0.03, x - w / 2 - fw / 2, y, 0.015, { c: frame, r: 0.004 });
  p.rbox('wood', fw, h, 0.03, x + w / 2 + fw / 2, y, 0.015, { c: frame, r: 0.004 });
}

/** Floating wall shelf. Local: wall at z = 0; y = top surface. */
export function wallShelf(p: Piece, w: number, x: number, y: number, depth = 0.18, color = C.oak): void {
  p.rbox('wood', w, 0.03, depth, x, y - 0.015, depth / 2, { c: color, r: 0.005 });
}

/** A short row of upright books on a shelf (x = left end, y = shelf top). */
export function bookRow(p: Piece, x: number, y: number, z: number, n: number, seed: number): number {
  const cols = [0x8c3b2a, 0x2a5a74, 0xb8860b, 0x4a6741, 0xe8dcc4, 0x94502e, 0x374f63, 0xd9cdb8];
  let cx = x; let s = seed;
  for (let i = 0; i < n; i++) {
    s = (s * 16807) % 2147483647;
    const bw = 0.022 + (s % 100) / 100 * 0.02;
    const bh = 0.17 + ((s >> 7) % 100) / 100 * 0.07;
    p.box('paint', bw, bh, 0.13, cx + bw / 2, y + bh / 2, z, { c: cols[(s >> 3) % cols.length] });
    cx += bw + 0.002;
  }
  return cx;
}

/** Leafy plant in a ceramic pot (procedural, ~250 tris). */
export function pottedPlant(p: Piece, s: number, pot: number): void {
  p.cyl('ceramic', 0.075 * s, 0.055 * s, 0.13 * s, 0, 0.065 * s, 0, { c: pot, n: 14 });
  p.cyl('paint', 0.068 * s, 0.068 * s, 0.004, 0, 0.128 * s, 0, { c: 0x3a2c20, n: 12 });
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4; const tilt = 0.25 + (i % 4) * 0.17; const len = (0.2 + (i % 3) * 0.06) * s;
    const leaf = new THREE.SphereGeometry(1, 6, 4);
    leaf.scale(0.035 * s, len / 2, 0.012 * s);
    leaf.translate(0, len / 2, 0);
    leaf.rotateZ(tilt);
    leaf.rotateY(a);
    p.geo('paint', leaf, 0, 0.12 * s, 0, { c: i % 2 === 0 ? 0x4f7d48 : 0x6a9960 });
  }
}

/** Towel hanging over a rail (two faces + rounded fold). Local: wall at z = 0, y = rail height. */
export function hangingTowel(p: Piece, w: number, drop: number, x: number, color: number, seed: number): void {
  p.geo('fabric', drapeGeo(w, drop, 2, 0.008, seed), x, 0.012, 0.058, { c: color });
  p.geo('fabric', softBox(w, 0.03, 0.036, 0.014, 2), x, 0.004, 0.044, { c: color });
}

/** Living-room shelving that replaces the three chunky Kenney units (world frame). */
export function libraryShelves(kit: Kit): void {
  const p = kit.piece(0, 0, 0);
  const col = C.walnut;
  const xc = -6.17; const depth = 0.48;
  // uprights at each bay edge; bays hold the instanced books from houseDecor
  [-4.0, -3.15, -2.25, -1.4].forEach((z) => p.rbox('wood', depth, 1.8, 0.05, xc, 0.9, z, { c: col, r: 0.006, grain: 1 }));
  // shelf boards: tops at 0.26 / 0.74 / 1.22 (book floors), cap at 1.79
  [0.26, 0.74, 1.22].forEach((y) => p.rbox('wood', depth - 0.02, 0.036, 2.6, xc - 0.005, y - 0.018, -2.7, { c: col, r: 0.005 }));
  p.rbox('wood', depth + 0.03, 0.05, 2.7, xc + 0.005, 1.805, -2.7, { c: col, r: 0.008 });
  p.box('wood', depth - 0.04, 0.08, 2.6, xc - 0.02, 0.04, -2.7, { c: C.walnutDark, ao: 0.6 });
  p.box('wood', 0.02, 1.76, 2.6, -6.41, 0.9, -2.7, { c: C.walnutDark, grain: 1, ao: 0.82 });
}

/* ------------------------------------------------------------------ */
/* Decals: contact shadows, crease AO, warm light washes               */
/* ------------------------------------------------------------------ */
export class DecalKit {
  private pos: number[] = [];
  private uv: number[] = [];
  private col: number[] = [];
  private idx: number[] = [];

  private quad(v: number[][], uvr: [number, number, number, number], rgb: [number, number, number], a: number[]): void {
    const base = this.pos.length / 3;
    const [u0, v0, u1, v1] = uvr;
    const uvs = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
    for (let i = 0; i < 4; i++) {
      this.pos.push(v[i][0], v[i][1], v[i][2]);
      this.uv.push(uvs[i][0], uvs[i][1]);
      this.col.push(rgb[0], rgb[1], rgb[2], a[i]);
    }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /** Soft blob on the floor (footprint w x d plus a soft margin). */
  blob(x: number, z: number, w: number, d: number, strength = 0.5, margin = 0.16, y = 0.017, rgb: [number, number, number] = [0.03, 0.02, 0.012]): void {
    const hw = w / 2 + margin; const hd = d / 2 + margin;
    this.quad(
      [[x - hw, y, z + hd], [x + hw, y, z + hd], [x + hw, y, z - hd], [x - hw, y, z - hd]],
      [0, 0, 0.5, 1], rgb, [strength, strength, strength, strength],
    );
  }

  /** Floor strip along an edge from a to b; dark at the edge, fading over `width` toward (nx, nz). */
  crease(ax: number, az: number, bx: number, bz: number, nx: number, nz: number, width: number, strength: number, y = 0.0165): void {
    // winding must face up: flip the edge direction when needed
    const cross = (bx - ax) * nz - (bz - az) * nx;
    const [x0, z0, x1, z1] = cross < 0 ? [ax, az, bx, bz] : [bx, bz, ax, az];
    this.quad(
      [[x0, y, z0], [x1, y, z1], [x1 + nx * width, y, z1 + nz * width], [x0 + nx * width, y, z0 + nz * width]],
      [0.56, 0, 0.94, 1], [0.03, 0.02, 0.012], [strength, strength, strength, strength],
    );
  }

  /** Blob on a wall: centre (x, y, z), facing (nx, nz), size w x h. */
  wall(x: number, y: number, z: number, nx: number, nz: number, w: number, h: number, strength: number, rgb: [number, number, number] = [0.03, 0.02, 0.012]): void {
    // tangent = up x normal, so the quad winds counter-clockwise seen from the room
    const tx = nz; const tz = -nx;
    const hw = w / 2; const hh = h / 2;
    this.quad(
      [[x - tx * hw, y - hh, z - tz * hw], [x + tx * hw, y - hh, z + tz * hw], [x + tx * hw, y + hh, z + tz * hw], [x - tx * hw, y + hh, z - tz * hw]],
      [0, 0, 0.5, 1], rgb, [strength, strength, strength, strength],
    );
  }

  build(mat: THREE.Material, name: string): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 4));
    g.setIndex(this.idx);
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = name;
    mesh.renderOrder = 1;
    mesh.userData.noExport = true; // never bake the fake shadows into the lightmap
    return mesh;
  }
}

/** Wall/floor crease AO along every skirting board, skipping door and arch openings. */
export function roomCreases(dk: DecalKit): void {
  interface Gap { axis: 'x' | 'z'; at: number; a: number; b: number }
  // axis 'x' = the wall runs along X (at fixed z); a..b = the opening
  const gaps: Gap[] = [
    { axis: 'x', at: -0.8, a: 0.125, b: 1.075 }, { axis: 'x', at: -0.8, a: 4.525, b: 5.475 },
    { axis: 'x', at: 0.8, a: -4.275, b: -3.325 }, { axis: 'x', at: 0.8, a: 0.525, b: 1.475 },
    { axis: 'x', at: 2.0, a: 5.125, b: 6.075 },
    { axis: 'z', at: -1.2, a: -2.65, b: -1.15 }, { axis: 'z', at: -1.2, a: -0.475, b: 0.475 },
    { axis: 'z', at: 3.4, a: -0.7, b: 0.7 },
  ];
  const rooms: [number, number, number, number][] = [
    [-6.5, -1.2, -5.0, 0.8], [-1.2, 6.5, -5.0, -0.8], [3.4, 6.5, -0.8, 2.0], [-1.2, 3.4, -0.8, 0.8],
    [-6.5, -1.2, 0.8, 5.0], [-1.2, 3.4, 0.8, 5.0], [3.4, 6.5, 2.0, 5.0],
  ];
  const T = 0.075 + 0.018; // wall half-thickness + skirting
  const W = 0.2; const S = 0.3;
  const spans = (axis: 'x' | 'z', at: number, a: number, b: number): [number, number][] => {
    let out: [number, number][] = [[a, b]];
    gaps.filter((g) => g.axis === axis && Math.abs(g.at - at) < 1e-6).forEach((g) => {
      const next: [number, number][] = [];
      out.forEach(([s0, s1]) => {
        if (g.b <= s0 || g.a >= s1) { next.push([s0, s1]); return; }
        if (g.a > s0) next.push([s0, g.a]);
        if (g.b < s1) next.push([g.b, s1]);
      });
      out = next;
    });
    return out;
  };
  rooms.forEach(([x0, x1, z0, z1]) => {
    spans('x', z0, x0 + T, x1 - T).forEach(([a, b]) => dk.crease(a, z0 + T, b, z0 + T, 0, 1, W, S));
    spans('x', z1, x0 + T, x1 - T).forEach(([a, b]) => dk.crease(a, z1 - T, b, z1 - T, 0, -1, W, S));
    spans('z', x0, z0 + T, z1 - T).forEach(([a, b]) => dk.crease(x0 + T, a, x0 + T, b, 1, 0, W, S));
    spans('z', x1, z0 + T, z1 - T).forEach(([a, b]) => dk.crease(x1 - T, a, x1 - T, b, -1, 0, W, S));
  });
}

/* ------------------------------------------------------------------ */
/* The whole pass: furniture + dressing + grounding                    */
/* ------------------------------------------------------------------ */
const HALF = Math.PI / 2;

/** Static door lining (jambs + head) for an opening centred at (cx, cz). */
export function doorLining(p: Piece): void {
  [-1, 1].forEach((s) => p.rbox('paint', 0.03, 2.1, 0.17, s * 0.46, 1.05, 0, { c: C.white, r: 0.004 }));
  p.rbox('paint', 0.95, 0.03, 0.17, 0, 2.085, 0, { c: C.white, r: 0.004 });
}

/**
 * Builds every procedural furniture piece, the room dressing and the fake
 * grounding (contact shadows / crease AO / light washes) and adds it to the
 * scene. Purely visual — House3D owns colliders, anchors and the door rigs.
 */
export function buildFurniture(scene: THREE.Scene, fm: FurnMats, glowTex: THREE.Texture): void {
  const kLiving = new Kit(fm); const kKitchen = new Kit(fm); const kB1 = new Kit(fm);
  const kB2 = new Kit(fm); const kBath = new Kit(fm); const kHall = new Kit(fm);
  const sh = new DecalKit(); const wash = new DecalKit();
  const warm: [number, number, number] = [1.0, 0.72, 0.4];
  const blobBox = (x0: number, x1: number, z0: number, z1: number, s = 0.5, margin = 0.16) =>
    sh.blob((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, s, margin);
  const glow = (x: number, y: number, z: number, size: number, opacity: number) => {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, transparent: true, opacity, color: 0xffd9a8, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    sp.scale.set(size, size, 1);
    sp.position.set(x, y, z);
    scene.add(sp);
  };
  const rug = (kind: 'kids' | 'berber' | 'bath', w: number, d: number, x: number, z: number, rotZ = 0) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d),
      new THREE.MeshStandardMaterial({ map: makeWovenRugTexture(kind), roughness: 1 }));
    m.rotation.x = -HALF; m.rotation.z = rotZ;
    m.position.set(x, 0.0125, z);
    scene.add(m);
    if (rotZ === 0) sh.blob(x, z, w, d, 0.22, 0.05, 0.0105);
    else sh.blob(x, z, d, w, 0.22, 0.05, 0.0105);
  };

  roomCreases(sh);

  /* ---------------- LIVING ---------------- */
  libraryShelves(kLiving);
  floorLamp(kLiving.piece(-2.92, -0.72), 1.44);
  blobBox(-6.44, -5.9, -4.05, -1.35, 0.5);
  sh.wall(-6.417, 0.95, -2.7, 1, 0, 3.3, 2.3, 0.3);
  blobBox(-5.15, -3.25, -4.8, -4.4, 0.5);           // TV cabinet
  blobBox(-5.19, -3.21, -1.85, -0.95, 0.55);        // sofa
  sh.blob(-4.2, -3.35, 1.0, 1.0, 0.4, 0.2, 0.0175); // coffee table (above the rug)
  sh.blob(-2.0, -4.15, 0.8, 0.8, 0.5);              // armchair
  sh.blob(-5.95, -4.45, 0.34, 0.34, 0.45);          // tall plant
  sh.blob(-2.92, -0.72, 0.26, 0.26, 0.4, 0.1);      // floor lamp
  wash.wall(-2.92, 1.5, 0.717, 0, -1, 1.5, 1.7, 0.16, warm);

  /* ---------------- KITCHEN ---------------- */
  kitchenRun(kKitchen);
  sh.crease(-1.12, -4.0, 3.16, -4.0, 0, 1, 0.3, 0.55);
  fridge(kKitchen.piece(5.95, -4.65), 0.817, 0.555, 1.82);
  blobBox(5.54, 6.36, -4.93, -4.37, 0.5);
  sh.wall(5.95, 0.95, -4.917, 0, 1, 1.15, 2.2, 0.26);
  wardrobe(kKitchen.piece(6.1, -2.2, -HALF), { w: 1.02, d: 0.6375, h: 2.3, color: C.sage, handle: C.brass }); // pantry
  blobBox(5.78, 6.42, -2.71, -1.69, 0.5);
  sh.wall(6.417, 1.15, -2.2, -1, 0, 1.4, 2.6, 0.2);
  diningTable(kKitchen.piece(3.95, -2.5), 1.767, 0.94, 0.7);
  blobBox(3.07, 4.83, -2.97, -2.03, 0.34, 0.22);
  ([[3.6, -3.1], [4.4, -3.1], [3.4, -1.9], [4.2, -1.9]] as const).forEach(([x, z]) => sh.blob(x, z, 0.4, 0.5, 0.36, 0.1));
  // warm wash from the under-cabinet strips onto the backsplash and worktop
  wash.wall(-0.34, 1.2, -4.905, 0, 1, 1.9, 0.75, 0.3, warm);
  wash.wall(2.71, 1.2, -4.905, 0, 1, 1.1, 0.75, 0.3, warm);

  /* ---------------- ENTRANCE + HALLWAY ---------------- */
  wardrobe(kHall.piece(2.6, -0.4, 0), { w: 1.02, d: 0.6375, h: 2.3, color: C.white }); // hall closet
  blobBox(2.09, 3.11, -0.72, -0.08, 0.5);
  sh.wall(2.6, 1.15, -0.717, 0, 1, 1.4, 2.6, 0.2);
  sconce(kHall.piece(2.9, 0.725, Math.PI, 1.9));
  wash.wall(2.9, 1.86, 0.717, 0, -1, 1.2, 1.3, 0.26, warm);
  glow(2.9, 1.92, 0.6, 0.5, 0.45);
  blobBox(3.58, 4.32, -0.71, -0.09, 0.42);          // console table
  blobBox(3.54, 4.76, 1.24, 1.96, 0.5);             // shoe cabinet
  blobBox(6.13, 6.43, 1.15, 2.1, 0.4, 0.1);         // shoe rack
  sh.blob(-0.7, -1.35, 0.4, 0.4, 0.42);             // plants
  sh.blob(2.95, 4.5, 0.45, 0.45, 0.42);
  wash.wall(3.7, 1.15, -0.717, 0, 1, 1.3, 1.5, 0.2, warm); // console lamp
  // front door: closed leaf in a darker wood on the east wall
  doorLeaf(kHall.piece(6.395, 0.6 - 0.5, -HALF), { w: 1.0, h: 2.06, wood: C.walnut, panel: C.walnutDark, metal: C.brass });

  /* ---------------- BEDROOM 1 (kids) ---------------- */
  bunkBed(kB1.piece(-6.425, 2.9, HALF), 1.965, 1.02);
  blobBox(-6.43, -4.45, 2.39, 3.41, 0.55);
  sh.wall(-6.417, 0.8, 2.9, 1, 0, 1.5, 2.0, 0.3);
  deskChair(kB1.piece(-2.6, 1.98, Math.PI), C.teal);
  sh.blob(-2.6, 1.98, 0.5, 0.5, 0.38);
  monitor(kB1.piece(-2.62, 1.1, 0, 0.74));
  wardrobe(kB1.piece(-1.6, 3.6, -HALF), { w: 1.02, d: 0.6375, h: 2.3, color: C.white, handle: C.brass });
  blobBox(-1.92, -1.28, 3.09, 4.11, 0.5);
  sh.wall(-1.283, 1.15, 3.6, -1, 0, 1.4, 2.6, 0.2);
  blobBox(-3.125, -2.075, 0.94, 1.6, 0.36);         // desk
  blobBox(-1.86, -1.24, 0.9, 2.3, 0.5);             // piano
  blobBox(-4.98, -4.22, 4.59, 4.85, 0.45);          // toy shelf
  rug('kids', 2.1, 1.35, -3.45, 3.25);
  {
    // window (west wall): one drape on the free side + rod
    curtains(kB1.piece(-6.425, 1.35, HALF, 2.38), 1.1, 2.22, C.blush, 2, [-1]);
    // north wall: two framed prints + a shelf over the desk
    const n = kB1.piece(0, 0.875, 0);
    framedArt(n, 3, 0.4, 0.5, -5.55, 1.55, C.oak);
    framedArt(n, 1, 0.4, 0.5, -4.95, 1.55, C.oak);
    wallShelf(n, 0.95, -2.6, 1.5, 0.19);
    const bx = bookRow(n, -3.02, 1.5, 0.1, 9, 77);
    pottedPlant(n.sub(-2.28, 1.5, 0.1), 0.62, 0xf1ebdf);
    n.rbox('paint', 0.09, 0.09, 0.09, bx + 0.09, 1.545, 0.1, { c: C.mustard, r: 0.012, ry: 0.4 });
    sh.wall(-2.6, 1.44, 0.883, 0, 1, 1.1, 0.22, 0.3);
    // bean bag in the free corner
    const bp = kB1.piece(-6.0, 4.5, 0.6);
    const seatG = new THREE.SphereGeometry(0.37, 18, 12);
    seatG.scale(1, 0.58, 1);
    bp.geo('fabric', seatG, 0, 0.2, 0.03, { c: 0xe9c9ba });
    const backG = new THREE.SphereGeometry(0.27, 16, 10);
    backG.scale(1.15, 0.95, 0.8);
    bp.geo('fabric', backG, 0, 0.36, -0.17, { c: 0xe9c9ba });
    sh.blob(-6.0, 4.5, 0.6, 0.6, 0.5, 0.14);
  }

  /* ---------------- BEDROOM 2 (parents) ---------------- */
  doubleBed(kB2.piece(-1.126, 3.0, HALF), 1.91, 1.62);
  blobBox(-1.13, 0.79, 2.19, 3.81, 0.6);
  sh.wall(-1.117, 0.75, 3.0, 1, 0, 2.1, 1.6, 0.3);
  wardrobe(kB2.piece(3.0, 1.7, -HALF), { w: 1.02, d: 0.6375, h: 2.3, color: C.greige });
  blobBox(2.68, 3.32, 1.19, 2.21, 0.5);
  sh.wall(3.317, 1.15, 1.7, -1, 0, 1.4, 2.6, 0.2);
  blobBox(-1.12, -0.7, 1.47, 2.03, 0.45);           // nightstands
  blobBox(-1.12, -0.7, 3.97, 4.53, 0.45);
  blobBox(1.33, 2.47, 4.27, 4.93, 0.5);             // dresser
  rug('berber', 1.7, 2.5, 0.95, 3.0, HALF);
  [1.75, 4.25].forEach((z) => {
    const y = tableLamp(kB2.piece(-0.97, z + (z < 3 ? 0.02 : -0.02), 0, 0.7), z < 3 ? 0xe9e2d2 : 0xe9e2d2, 1.05);
    glow(-0.97, 0.7 + y, z, 0.62, 0.42);
    wash.wall(-1.117, 1.2, z, 1, 0, 1.25, 1.5, 0.2, warm);
  });
  {
    const w = kB2.piece(-1.125, 3.0, HALF);
    framedArt(w, 0, 0.46, 0.575, -0.34, 1.72, C.walnut);
    framedArt(w, 2, 0.46, 0.575, 0.34, 1.72, C.walnut);
    curtains(kB2.piece(0.2, 4.925, Math.PI, 2.38), 1.1, 2.22, C.linen, 5);
    framedArt(kB2.piece(0, 0.875, 0), 1, 0.42, 0.525, 2.05, 1.55, C.walnut);
  }

  /* ---------------- BATHROOM ---------------- */
  bathtub(kBath.piece(4.25, 2.48), 1.547, 0.728);
  sh.crease(3.48, 2.85, 5.03, 2.85, 0, 1, 0.26, 0.5);
  vanity(kBath.piece(6.2, 3.6, -HALF), 0.527, 0.45);
  sh.blob(6.2, 3.6, 0.4, 0.5, 0.3, 0.14);
  sh.wall(6.416, 0.62, 3.6, -1, 0, 0.8, 0.7, 0.3);
  wash.wall(6.416, 1.52, 3.6, -1, 0, 1.25, 1.25, 0.34, warm);
  mirrorCabinet(kBath.piece(6.425, 4.35, -HALF, 1.12), 0.44, 0.7, 0.14);
  toilet(kBath.piece(4.0, 4.54, Math.PI), 0.7634);
  sh.blob(4.0, 4.6, 0.36, 0.56, 0.45, 0.12);
  washingMachine(kBath.piece(5.9, 4.61, Math.PI), 0.62);
  blobBox(5.59, 6.21, 4.3, 4.92, 0.5);
  sh.blob(5.15, 4.55, 0.4, 0.4, 0.4, 0.1);          // laundry basket
  rug('bath', 0.9, 0.55, 4.25, 3.28);
  {
    // oak shelf over the toilet: rolled towels + a plant
    const s = kBath.piece(4.0, 4.925, Math.PI);
    wallShelf(s, 0.62, 0, 1.38, 0.2);
    [[-0.19, C.white], [-0.06, C.sage], [-0.125, C.linen]].forEach(([x, c], i) => {
      s.cyl('fabric', 0.06, 0.06, 0.17, x, 1.38 + 0.06 + (i === 2 ? 0.105 : 0), 0.1, { c, n: 12, rx: HALF });
    });
    pottedPlant(s.sub(0.17, 1.38, 0.1), 0.6, 0xf1ebdf);
    sh.wall(4.0, 1.32, 4.917, 0, -1, 0.75, 0.22, 0.3);
  }

  ([[kLiving, 'furn-living'], [kKitchen, 'furn-kitchen'], [kHall, 'furn-hall'], [kB1, 'furn-bed1'], [kB2, 'furn-bed2'], [kBath, 'furn-bath']] as const)
    .forEach(([k, name]) => scene.add(k.build(name)));
  scene.add(sh.build(fm.shadow, 'contact-shadows'));
  scene.add(wash.build(fm.wash, 'light-washes'));
}
