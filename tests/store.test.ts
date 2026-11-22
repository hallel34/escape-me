import { beforeEach, describe, expect, it } from 'vitest';
import type { GameConfig, StageType } from '../src/types';
import { STAGE_ORDER_ALL } from '../src/types';
import { DEMO_CONFIG } from '../src/demo';
import { checkReadiness, contentIssues, displayName, findSpotConflicts, hasDemoMarker, stageStatus } from '../src/validation';

/* minimal localStorage for the storage-layer tests */
class MemStorage {
  private m = new Map<string, string>();
  failWrites: null | 'quota' | 'blocked' = null;
  getItem(k: string) { return this.m.has(k) ? (this.m.get(k) as string) : null; }
  setItem(k: string, v: string) {
    if (this.failWrites === 'quota') { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; }
    if (this.failWrites === 'blocked') throw new Error('SecurityError');
    this.m.set(k, v);
  }
  removeItem(k: string) { this.m.delete(k); }
  clear() { this.m.clear(); }
}
const mem = new MemStorage();
(globalThis as unknown as { localStorage: MemStorage }).localStorage = mem;

const store = await import('../src/store');
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const demo = (): GameConfig => clone(DEMO_CONFIG);

beforeEach(() => { mem.clear(); mem.failWrites = null; });

describe('draft vs playable (QA-01, QA-16)', () => {
  it('1. a draft with four stages and a custom name survives save + load', () => {
    const d = demo(); d.celebrantName = 'בדיקת QA'; d.stageOrder = d.stageOrder.slice(0, 4);
    expect(store.saveDraft(d, 1)).toEqual({ ok: true });
    const back = store.loadDraft();
    expect(back.draft?.celebrantName).toBe('בדיקת QA');
    expect(back.draft?.stageOrder).toHaveLength(4);
    expect(back.step).toBe(1);
  });
  it('2. zero stages / empty name are saved as drafts but are not publishable', () => {
    const d = demo(); d.celebrantName = '   '; d.stageOrder = [];
    expect(store.saveDraft(d, 0).ok).toBe(true);
    const back = store.loadDraft().draft as GameConfig;
    expect(back.stageOrder).toEqual([]);
    const paths = checkReadiness(back).errors.map((e) => e.path);
    expect(paths).toContain('celebrantName');
    expect(paths).toContain('stageOrder');
    expect(store.normalizeConfig(back)).toBeNull();
  });
  it('migrates the pre-v10 save without deleting it, even when it was not playable', () => {
    const old = demo(); old.celebrantName = 'ישן'; old.stageOrder = old.stageOrder.slice(0, 3);
    mem.setItem(store.LEGACY_KEY, JSON.stringify(old));
    const back = store.loadDraft();
    expect(back.migrated).toBe(true);
    expect(back.draft?.celebrantName).toBe('ישן');
    expect(mem.getItem(store.LEGACY_KEY)).not.toBeNull();
  });
  it('damaged saved data is set aside as a backup, not silently dropped', () => {
    mem.setItem(store.DRAFT_KEY, '{"v":2,"config":');
    const back = store.loadDraft();
    expect(back.draft).toBeNull();
    expect(back.notice).toBe('saved-corrupt');
    expect(store.corruptBackup()).toBe('{"v":2,"config":');
  });
  it('14. a failing storage write reports failure (never "saved")', () => {
    mem.failWrites = 'quota';
    expect(store.saveDraft(demo(), 0)).toEqual({ ok: false, reason: 'quota' });
    mem.failWrites = 'blocked';
    expect(store.saveDraft(demo(), 0)).toEqual({ ok: false, reason: 'unavailable' });
  });
});

describe('share link and import', () => {
  it('3. a valid Hebrew game survives encode/decode unchanged', () => {
    const g = store.normalizeConfig(demo()) as GameConfig;
    const back = store.decodeConfig(store.encodeConfig(g));
    expect(back).toEqual(g);
    expect(back?.celebrantName).toBe('נועה (דוגמה)');
  });
  it('pre-v9 plain base64 links still open', () => {
    const b64 = Buffer.from(JSON.stringify(demo()), 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    expect(store.decodeConfig(b64)?.stageOrder).toHaveLength(5);
  });
  it('4. import with `life-order: {}` is refused with a field path and touches no storage', () => {
    const mine = demo(); mine.celebrantName = 'הטיוטה שלי';
    store.saveDraft(mine, 2);
    const bad = demo(); (bad.contents as unknown as Record<string, unknown>)['life-order'] = {};
    const r = store.parseImportedDetailed(JSON.stringify(bad));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues.some((i) => i.path.startsWith('contents.life-order'))).toBe(true);
    expect(store.loadDraft().draft?.celebrantName).toBe('הטיוטה שלי');
  });
  it('5. duplicate stage types are not a ready game', () => {
    const g = demo(); g.stageOrder = ['life-order', 'life-order', 'life-order', 'life-order', 'life-order'];
    expect(store.parseImported(JSON.stringify(g))).toBeNull();
    expect(checkReadiness(g).errors.some((e) => e.path === 'stageOrder')).toBe(true);
  });
  it('a name of spaces only is refused', () => {
    const g = demo(); g.celebrantName = '   ';
    expect(store.parseImported(JSON.stringify(g))).toBeNull();
  });
  it('not JSON at all is refused, not thrown', () => {
    expect(store.parseImportedDetailed('{{{').ok).toBe(false);
    expect(store.decodeConfigDetailed('z.@@@')).toEqual({ ok: false, reason: 'corrupt' });
  });
});

describe('per-type content validation (QA-03)', () => {
  it.each(STAGE_ORDER_ALL)('%s: the template is valid and an empty object is not', (t: StageType) => {
    expect(contentIssues(t, DEMO_CONFIG.contents[t])).toEqual([]);
    expect(contentIssues(t, {}).length).toBeGreaterThan(0);
    expect(contentIssues(t, null).length).toBeGreaterThan(0);
  });
  it('wrong types and out-of-range values are reported', () => {
    expect(contentIssues('life-order', { ...DEMO_CONFIG.contents['life-order'], stations: 'x' }).some((i) => i.path.endsWith('stations'))).toBe(true);
    const cf = clone(DEMO_CONFIG.contents['compass-facts']) as { facts: { bearing: number }[] }; cf.facts[0].bearing = 720;
    expect(contentIssues('compass-facts', cf).length).toBe(1);
    const im = clone(DEMO_CONFIG.contents['inspiration-message']) as { correctIndex: number }; im.correctIndex = 9;
    expect(contentIssues('inspiration-message', im).some((i) => i.path.endsWith('correctIndex'))).toBe(true);
  });
});

describe('6. hotspot collisions', () => {
  const base = () => { const g = demo(); g.world!.pickups.push({ id: 'p2', room: 'entrance', hotspot: 'key-bowl', itemId: 'silver-key', foundText: 'x' }); g.world!.items['silver-key'] = { label: 'מפתח כסף', emoji: '🔑' }; return g; };
  const cases: [string, (g: GameConfig) => void][] = [
    ['stage + stage', (g) => { g.world!.placements['photo-puzzle'] = { ...g.world!.placements['life-order']! }; }],
    ['stage + item', (g) => { g.world!.pickups[0].room = 'living'; g.world!.pickups[0].hotspot = 'tv'; }],
    ['stage + final target', (g) => { g.world!.finalTarget.room = 'living'; g.world!.finalTarget.hotspot = 'tv'; }],
    ['item + item', (g) => { g.world!.pickups[1].room = g.world!.pickups[0].room; g.world!.pickups[1].hotspot = g.world!.pickups[0].hotspot; }],
  ];
  it.each(cases)('%s is reported as a blocking error, and repaired when such a game is loaded', (_n, mutate) => {
    const g = base(); mutate(g);
    expect(findSpotConflicts(g.world!, g.stageOrder)).toHaveLength(1);
    expect(checkReadiness(g).errors.some((e) => e.path.startsWith('world.spots.'))).toBe(true);
    const loaded = store.parseImported(JSON.stringify(g));
    expect(loaded).not.toBeNull();
    expect(findSpotConflicts(loaded!.world!, loaded!.stageOrder)).toHaveLength(0);
  });
});

describe('solvability (QA-04)', () => {
  it('7. a required item with no source blocks publishing', () => {
    const g = demo(); g.world!.items['never'] = { label: 'לא קיים', emoji: '❓' }; g.world!.finalTarget.requiresItem = 'never';
    expect(checkReadiness(g).errors.some((e) => e.path === 'world.finalTarget.requiresItem')).toBe(true);
    expect(store.parseImported(JSON.stringify(g))).toBeNull();
  });
  it('the required item counts as obtainable from a stage reward or a hidden item', () => {
    expect(checkReadiness(demo()).errors).toEqual([]); // brass-key comes from the life-order stage
    const g = demo(); g.world!.placements['life-order']!.givesItem = undefined;
    expect(checkReadiness(g).errors.some((e) => e.path === 'world.finalTarget.requiresItem')).toBe(true);
    g.world!.pickups.push({ id: 'k', room: 'entrance', hotspot: 'key-bowl', itemId: 'brass-key', foundText: 'מפתח' });
    expect(checkReadiness(g).errors).toEqual([]);
  });
  it('leftover template text is a warning (not an error) once the name is changed', () => {
    const g = demo(); g.celebrantName = 'מאיה';
    const r = checkReadiness(g);
    expect(r.errors).toEqual([]);
    expect(r.warnings.length).toBeGreaterThan(0);
  });
});

describe('13. sessions are per game', () => {
  it('two different games have different ids and independent progress', () => {
    const a = store.normalizeConfig(demo()) as GameConfig;
    const bRaw = demo(); bRaw.celebrantName = 'מאיה';
    const b = store.normalizeConfig(bRaw) as GameConfig;
    expect(store.gameId(a)).not.toBe(store.gameId(b));
    store.saveSession({ v: 1, gameId: store.gameId(a), results: [{ type: 'life-order', score: 300, seconds: 10, hintsUsed: 0 }], inventory: ['brass-key'], takenPickups: [], itemNotes: {}, carry: {}, playSeconds: 12, finished: false, prefer2D: false, updatedAt: 0 });
    expect(store.loadSession(store.gameId(a))?.results).toHaveLength(1);
    expect(store.loadSession(store.gameId(b))).toBeNull();
  });
  it('a playable snapshot never replaces the draft', () => {
    const mine = demo(); mine.celebrantName = 'שלי'; mine.stageOrder = mine.stageOrder.slice(0, 2);
    store.saveDraft(mine, 1);
    store.saveLastGood(store.normalizeConfig(demo()) as GameConfig);
    expect(store.loadDraft().draft?.celebrantName).toBe('שלי');
    expect(store.loadLastGood()?.stageOrder).toHaveLength(5);
  });
});

describe('family tree: names, ids, decoys (V10-02, V10-03)', () => {
  type Slot = { id: string; role: string; name: string; gen: 0 | 1 | 2 };
  const FT = 'contents.family-tree.slots';
  const withTree = (slots: Slot[], decoys: string[] = ['דודה חנה']): GameConfig => {
    const g = demo(); g.contents['family-tree'].slots = slots; g.contents['family-tree'].decoys = decoys; return g;
  };
  const treeErrors = (g: GameConfig) => checkReadiness(g).errors.filter((e) => e.path.startsWith('contents.family-tree'));
  const dad: Slot = { id: 'dad', role: 'אבא', name: 'דוד', gen: 1 };
  const mom: Slot = { id: 'mom', role: 'אמא', name: 'מיכל', gen: 1 };

  it('the demo family tree stays valid', () => {
    expect(DEMO_CONFIG.stageOrder).toContain('family-tree');
    expect(DEMO_CONFIG.world?.placements['family-tree']?.mode).toBe('overlay');
    expect(treeErrors(demo())).toEqual([]);
    expect(contentIssues('family-tree', DEMO_CONFIG.contents['family-tree'])).toEqual([]);
    expect(store.parseImported(JSON.stringify(demo()))).not.toBeNull();
  });

  it.each([
    ['an empty name', ''],
    ['a whitespace-only name', '  \t '],
  ])('V10-03: two full slots + one with %s are blocked for play, share and import', (_label, name) => {
    const g = withTree([dad, mom, { id: 'bro', role: 'אח קטן', name, gen: 2 }]);
    const errs = treeErrors(g);
    expect(errs).toHaveLength(1);
    expect(errs[0]).toMatchObject({ path: FT, step: 3, stage: 'family-tree' });
    expect(errs[0].message).toContain('אח קטן'); // tells the creator WHICH role has no name
    expect(errs[0].message).toContain('חסר שם');
    expect(store.parseImported(JSON.stringify(g))).toBeNull();
    expect(store.normalizeConfig(g)).toBeNull();
    const detailed = store.parseImportedDetailed(JSON.stringify(g));
    expect(detailed.ok === false && detailed.issues.some((i) => i.path === FT)).toBe(true);
  });

  it('V10-03: a nameless slot without a role is reported by its position', () => {
    const errs = treeErrors(withTree([dad, mom, { id: 'x', role: ' ', name: '', gen: 2 }]));
    expect(errs).toHaveLength(1);
    expect(errs[0].message).toContain('מקום 3');
  });

  it('V10-03: every nameless slot is reported, and the draft still keeps them untouched', () => {
    const g = withTree([dad, { id: 'mom', role: 'אמא', name: '', gen: 1 }, { id: 'bro', role: 'אח קטן', name: '   ', gen: 2 }]);
    const msgs = treeErrors(g).map((e) => e.message).join('\n');
    expect(msgs).toContain('אמא'); expect(msgs).toContain('אח קטן');
    expect(store.saveDraft(g, 3)).toEqual({ ok: true });
    const back = store.loadDraft().draft as GameConfig;
    expect(back.contents['family-tree'].slots).toEqual(g.contents['family-tree'].slots); // not deleted, not auto-filled
  });

  it('V10-02: two relatives with the same name are a valid, shareable game', () => {
    const g = withTree([dad, mom, { id: 'gf', role: 'סבא', name: 'דוד', gen: 0 }, { id: 'gf2', role: 'סבא רבא', name: ' דוד ', gen: 0 }]);
    expect(treeErrors(g)).toEqual([]);
    const back = store.parseImported(JSON.stringify(g));
    expect(back?.contents['family-tree'].slots.map((s) => s.name)).toEqual(['דוד', 'מיכל', 'דוד', ' דוד ']); // nobody renamed or dropped
    expect(store.decodeConfig(store.encodeConfig(back as GameConfig))?.contents['family-tree'].slots).toHaveLength(4);
  });

  it('duplicate slot ids are blocked with a message naming both places', () => {
    const g = withTree([dad, mom, { id: 'dad', role: 'סבא', name: 'אברהם', gen: 0 }]);
    const errs = treeErrors(g);
    expect(errs).toHaveLength(1);
    expect(errs[0]).toMatchObject({ path: FT, step: 3, stage: 'family-tree' });
    expect(errs[0].message).toContain('מקום 1'); expect(errs[0].message).toContain('מקום 3');
    expect(store.parseImported(JSON.stringify(g))).toBeNull();
  });

  it('a decoy equal to a real name does not block (the game does not show it as a decoy)', () => {
    const g = withTree([dad, mom], ['דוד', ' מיכל ', 'השכן אבי']);
    expect(treeErrors(g)).toEqual([]);
    expect(store.parseImported(JSON.stringify(g))?.contents['family-tree'].decoys).toEqual(['דוד', ' מיכל ', 'השכן אבי']);
  });
});

describe('v11.1 director: name, demo marker, one status for steps 4 and 5', () => {
  it('an empty / blank name is a blocking error (the draft itself is still saved)', () => {
    for (const n of ['', '   ']) {
      const g = demo(); g.celebrantName = n;
      expect(checkReadiness(g).errors.some((e) => e.path === 'celebrantName' && e.step === 0)).toBe(true);
      expect(store.saveDraft(g, 0).ok).toBe(true);
      expect(store.loadDraft().draft?.celebrantName).toBe(n);
    }
  });
  it('a name still carrying "(דוגמה)" warns about the name AND the leftover demo content, but never blocks', () => {
    const r = checkReadiness(demo());
    expect(r.errors).toEqual([]);
    expect(r.warnings.some((w) => w.path === 'celebrantName' && w.step === 0)).toBe(true);
    expect(r.warnings.some((w) => w.stage)).toBe(true);
  });
  it('a plain "נועה" or a renamed game does not get the name warning', () => {
    const g = demo(); g.celebrantName = 'נועה';
    expect(checkReadiness(g).warnings).toEqual([]);
    g.celebrantName = 'מאיה';
    expect(checkReadiness(g).warnings.some((w) => w.path === 'celebrantName')).toBe(false);
  });
  it('displayName strips a trailing demo marker robustly', () => {
    expect(displayName('נועה (דוגמה)')).toBe('נועה');
    expect(displayName('  נועה   (דוגמה)  ')).toBe('נועה');
    expect(displayName('נועה\u00a0( דוגמה )')).toBe('נועה');
    expect(displayName('נועה (דוגמה) (דוגמה)')).toBe('נועה');
    expect(displayName('נועה')).toBe('נועה');
    expect(displayName('')).toBe('');
    expect(displayName('(דוגמה) נועה')).toBe('(דוגמה) נועה'); // only a trailing marker
    expect(hasDemoMarker('נועה (דוגמה)')).toBe(true);
    expect(hasDemoMarker('נועה')).toBe(false);
  });
  it('stageStatus: step 4 and step 5 read the same verdict (demo content is never "ready")', () => {
    const r = checkReadiness(demo());
    for (const t of demo().stageOrder) {
      const st = stageStatus(r, t);
      expect(st.status).toBe('demo');
      expect(r.warnings.some((w) => w.stage === t)).toBe(true);
    }
    const g = demo(); g.celebrantName = 'נועה';
    expect(demo().stageOrder.every((t) => stageStatus(checkReadiness(g), t).status === 'ok')).toBe(true);
  });
});
