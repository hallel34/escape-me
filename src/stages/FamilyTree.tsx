import { useEffect, useRef, useState } from 'react';
import type { StagePlayerProps, StageEditorProps, FamilyTreeContent } from '../types';
import { StringListField, TextField } from '../components/ui';
import { Icon } from '../ui/icons';
import './stages.css';
import './family-tree.css';

type Slot = FamilyTreeContent['slots'][number];

const GEN_LABELS: Record<number, string> = {
  0: 'דור הסבים והסבתות',
  1: 'דור ההורים',
  2: 'דור הילדים',
};

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = a[i]; a[i] = a[j]; a[j] = tmp;
  }
  return a;
}

/** One draggable-name chip. `key` is the chip's own identity, so two relatives may share a name. */
interface Chip { key: string; name: string }

const norm = (s: unknown): string => (typeof s === 'string' ? s.trim() : '');

/**
 * One chip per NAMED slot + one per decoy (V10-02). Names are compared after trim.
 * A decoy that is blank, repeats another decoy, or equals a real name is not shown:
 * a "decoy" that is also a correct answer would only be a second, identical chip.
 * So the number of chips called X always equals the number of slots called X.
 */
function buildChips(content: FamilyTreeContent): Chip[] {
  const real = content.slots.map((s, i) => ({ key: `s${i}`, name: norm(s.name) })).filter((c) => c.name !== '');
  const seen = new Set(real.map((c) => c.name));
  const decoys: Chip[] = [];
  content.decoys.forEach((d, i) => {
    const name = norm(d);
    if (name === '' || seen.has(name)) return;
    seen.add(name);
    decoys.push({ key: `d${i}`, name });
  });
  return [...real, ...decoys];
}

export function Player({ content, celebrantName, api }: StagePlayerProps<FamilyTreeContent>) {
  const finishedRef = useRef(false);
  const finishTimerRef = useRef<number | null>(null);
  const shakeTimerRef = useRef<number | null>(null);
  const errTimerRef = useRef<number | null>(null);

  const [chips] = useState<Chip[]>(() => shuffle(buildChips(content)));
  /** slot INDEX -> key of the chip placed there (indexes, not ids: ids may repeat in hand-edited files). */
  const [placed, setPlaced] = useState<Record<number, string>>({});
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [shakeIdx, setShakeIdx] = useState<number | null>(null);
  /** short error text under the tree (wrong / occupied slot, no chip selected) */
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => () => {
    if (finishTimerRef.current !== null) window.clearTimeout(finishTimerRef.current);
    if (shakeTimerRef.current !== null) window.clearTimeout(shakeTimerRef.current);
    if (errTimerRef.current !== null) window.clearTimeout(errTimerRef.current);
  }, []);

  // V10-03: a slot without a name can never be filled, so it is never REQUIRED. Readiness blocks
  // such a game from play/share; this only keeps the director's preview (a draft) from soft-locking.
  const playable = content.slots.map((s, i) => (norm(s.name) !== '' ? i : -1)).filter((i) => i >= 0);
  const usedKeys = new Set(Object.values(placed));
  const remainingChips = chips.filter((c) => !usedKeys.has(c.key));
  const selected = remainingChips.find((c) => c.key === selectedKey) ?? null;
  const gens = ([0, 1, 2] as const).filter((g) => content.slots.some((s) => s.gen === g));

  const finishOnce = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    api.finish();
  };

  const shake = (idx: number, msg: string) => {
    setShakeIdx(idx);
    setErrMsg(msg);
    if (shakeTimerRef.current !== null) window.clearTimeout(shakeTimerRef.current);
    shakeTimerRef.current = window.setTimeout(() => setShakeIdx(null), 1300);
    if (errTimerRef.current !== null) window.clearTimeout(errTimerRef.current);
    errTimerRef.current = window.setTimeout(() => setErrMsg(null), 5000); // long enough to read the advice
  };

  const onSlotTap = (idx: number) => {
    const want = norm(content.slots[idx].name);
    if (done || want === '') return;
    // an occupied slot: visible refusal, no penalty — the held name stays selected
    if (placed[idx] !== undefined) { if (selected) { shake(idx, 'המקום הזה כבר תפוס. חפשו מקום ריק.'); api.feedback('bad'); } return; }
    if (!selected) { shake(idx, 'קודם בחרו שם מהרשימה, ואז הקישו על מקומו.'); return; }
    if (selected.name === want) {
      const next = { ...placed, [idx]: selected.key };
      setPlaced(next);
      setErrMsg(null);
      setSelectedKey(null);
      api.addPoints(10);
      api.feedback('good');
      if (playable.every((i) => next[i] !== undefined)) {
        setDone(true);
        finishTimerRef.current = window.setTimeout(finishOnce, 900);
      }
    } else {
      api.addPoints(-15);
      api.feedback('bad');
      // guide, never name the right place: same generation is a warm hint, otherwise point at the role (and at the decoys)
      const sameGen = content.slots.some((s, i) => placed[i] === undefined && s.gen === content.slots[idx].gen && norm(s.name) === selected.name);
      shake(idx, sameGen ? 'לא נכון, אבל הדור מתאים. נסו מקום אחר באותה שורה.' : 'לא נכון. קראו את התפקיד שכתוב במקום, וזכרו שיש שמות שלא שייכים לעץ.'); // the chip stays selected
    }
  };

  return (
    <div className="st">
      <div className="note">{content.instructions}</div>

      <div className="ft-tree" role="group" aria-label={`עץ המשפחה של ${celebrantName}`}>
        {gens.map((g, gi) => (
          <div key={g}>
            {gi > 0 ? <div className="ft-connector" aria-hidden="true" /> : null}
            <div className="ft-gen-label">{GEN_LABELS[g]}</div>
            <div className="ft-row">
              {content.slots.map((slot, idx) => {
                if (slot.gen !== g) return null;
                const name = norm(slot.name);
                if (name === '') {
                  return (
                    <div key={idx} className="ft-slot blank" data-testid={`ft-slot-${idx}`} data-state="blank">
                      <span className="ft-role">{slot.role}</span>
                      <span className="ft-who">חסר שם</span>
                    </div>
                  );
                }
                const isPlaced = placed[idx] !== undefined;
                return (
                  <button
                    type="button"
                    key={idx}
                    data-testid={`ft-slot-${idx}`}
                    data-state={isPlaced ? 'placed' : 'empty'}
                    className={`ft-slot${isPlaced ? ' locked pop-in' : ' empty'}${!isPlaced && selected ? ' armed' : ''}${shakeIdx === idx ? ' shake wrong' : ''}`}
                    onClick={() => onSlotTap(idx)}
                  >
                    {isPlaced ? <span className="ft-check"><Icon name="check" size={14} /></span> : null}
                    <span className="ft-role">{slot.role}</span>
                    {isPlaced ? <span className="ft-name">{name}</span> : <span className="ft-who">מי כאן?</span>}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {done ? (
        <div className="st-win ft-success pop-in" data-testid="ft-success"><Icon name="check" /><h3>העץ הושלם, כל המשפחה במקום!</h3></div>
      ) : playable.length === 0 ? (
        <div className="panel ft-stuck" data-testid="ft-nothing-to-place">
          <p>אין בעץ הזה בני משפחה עם שם, אז אין מה לשבץ.</p>
          <button type="button" className="btn btn-coral" onClick={finishOnce}>המשך</button>
        </div>
      ) : (
        <div className="ft-tray">
          <p className="ft-prompt">
            {selected ? <><b>{selected.name}</b>: הקישו על המקום המתאים בעץ</> : 'בחרו שם, ואז הקישו על מקומו בעץ'}
          </p>
          <div className="ft-chips">
            {remainingChips.map((chip) => (
              <button
                type="button"
                key={chip.key}
                data-chip={chip.key}
                aria-pressed={selected?.key === chip.key}
                className={`ft-chip${selected?.key === chip.key ? ' sel' : ''}`}
                onClick={() => { setSelectedKey(selected?.key === chip.key ? null : chip.key); setErrMsg(null); }}
              >
                {chip.name}
              </button>
            ))}
          </div>
          <p className={`ft-error${errMsg ? ' on' : ''}`} role="alert" data-testid="ft-error">{errMsg ?? ''}</p>
          {errMsg ? null : <p className="muted ft-count">הושלמו {Object.keys(placed).length} מתוך {playable.length} מקומות · לא כל השמות שייכים לעץ</p>}
        </div>
      )}
    </div>
  );
}

export function Editor({ content, onChange }: StageEditorProps<FamilyTreeContent>) {
  // by INDEX, not by id: a hand-edited file may repeat an id, and then one edit must not hit two rows
  const updateSlot = (idx: number, patch: Partial<Slot>) => {
    onChange({ ...content, slots: content.slots.map((s, i) => (i === idx ? { ...s, ...patch } : s)) });
  };
  const removeSlot = (idx: number) => {
    onChange({ ...content, slots: content.slots.filter((_, i) => i !== idx) });
  };
  const addSlot = () => {
    const ids = new Set(content.slots.map((s) => s.id));
    const stamp = `slot${Date.now()}`;
    let id = stamp;
    for (let n = 2; ids.has(id); n++) id = `${stamp}-${n}`;
    onChange({ ...content, slots: [...content.slots, { id, role: '', name: '', gen: 1 as const }] });
  };
  const realNames = new Set(content.slots.map((s) => norm(s.name)).filter((n) => n !== ''));
  const clashingDecoys = [...new Set(content.decoys.map(norm).filter((d) => d !== '' && realNames.has(d)))];

  return (
    <div>
      <p className="field-legend">מקומות בעץ המשפחה</p>
      {content.slots.map((slot, i) => (
        <div className="ft-editor-slot" key={i}>
          <div className="ft-editor-slot-head">
            <span>מקום {i + 1}</span>
            <button type="button" className="icon-btn" aria-label={`הסרת מקום ${i + 1}`} onClick={() => removeSlot(i)}>✕</button>
          </div>
          <div className="field-row">
            <TextField label="תפקיד (למשל: סבא מצד אבא)" value={slot.role} onChange={(v) => updateSlot(i, { role: v })} />
            <TextField label="שם נכון" value={slot.name} onChange={(v) => updateSlot(i, { name: v })} />
          </div>
          {norm(slot.name) === '' ? (
            <p className="ft-editor-note" data-testid={`ft-missing-name-${i}`}>חסר שם — בלי שם אי אפשר לשחק או לשתף (הטיוטה נשמרת). כתבו שם או הסירו את המקום.</p>
          ) : null}
          <div className="field">
            <label>דור</label>
            <select aria-label={`דור של ${slot.role || slot.name || 'בן משפחה'}`} value={slot.gen} onChange={(e) => updateSlot(i, { gen: Number(e.target.value) as 0 | 1 | 2 })}>
              <option value={0}>0 · סבים</option>
              <option value={1}>1 · הורים</option>
              <option value={2}>2 · ילדים</option>
            </select>
          </div>
        </div>
      ))}
      <button type="button" className="btn btn-teal" onClick={addSlot}>+ הוסף מקום בעץ</button>
      <div style={{ height: 12 }} />
      <StringListField label="שמות מסיחים (לא שייכים למשפחה)" values={content.decoys} onChange={(v) => onChange({ ...content, decoys: v })} placeholder="שם מסיח…" />
      {clashingDecoys.length > 0 ? (
        <p className="ft-editor-note" data-testid="ft-decoy-clash">
          שימו לב: {clashingDecoys.map((d) => `"${d}"`).join(', ')} — זה גם שם של בן משפחה בעץ, ולכן הוא לא יוצג כשם מסיח. בחרו שם מסיח אחר.
        </p>
      ) : null}
    </div>
  );
}
