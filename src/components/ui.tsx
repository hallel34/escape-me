import { useEffect, useId, useState } from 'react';

/** `+15` / `-15` / `0` — the sign must never hop to the other side of the number inside Hebrew (RTL) text. */
export const signed = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `-${Math.abs(n)}` : '+0');

/** A signed (or any LTR) number isolated from the surrounding RTL text: renders "-15", never "15-". */
export function Signed({ value, text }: { value?: number; text?: string }) {
  return <bdi dir="ltr" className="signed-num">{text ?? signed(value ?? 0)}</bdi>;
}

export function Clapper() {
  return <div className="clapper" aria-hidden="true" />;
}

export function ScreenTitle({ title, subtitle }: { emoji?: string; title: string; subtitle?: string }) {
  // v2: cinematic serif title with a gold-rule ornament instead of a giant emoji.
  // (The emoji prop is still accepted from all existing callers, intentionally unused.)
  return (
    <div className="screen-title">
      <div className="screen-title-ornament" aria-hidden="true"><span /></div>
      <h1 className="screen-title-text">{title}</h1>
      {subtitle ? <p className="screen-title-sub">{subtitle}</p> : null}
    </div>
  );
}

export function TextField({ label, value, onChange, placeholder, error, testId }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; error?: string | null; testId?: string }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} data-testid={testId} value={value} placeholder={placeholder} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-err` : undefined} onChange={(e) => onChange(e.target.value)} />
      {error ? <span id={`${id}-err`} className="field-error" role="alert">{error}</span> : null}
    </div>
  );
}

export function TextAreaField({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <textarea id={id} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

/**
 * Numeric input that can be fully cleared and retyped (v9): the text is held
 * locally while typing, and parsing / clamping happens on blur (or Enter) —
 * not on every keystroke, which used to snap an empty field straight to 0.
 */
export function NumberField({ label, value, onChange, min, max, integer = true }: { label: string; value: number; onChange: (v: number) => void; min?: number; max?: number; integer?: boolean }) {
  const id = useId();
  const [text, setText] = useState(String(value));
  const [focused, setFocused] = useState(false);
  useEffect(() => { if (!focused) setText(String(value)); }, [value, focused]);
  const commit = () => {
    setFocused(false);
    let n = Number(text.replace(',', '.'));
    if (text.trim() === '' || !Number.isFinite(n)) { setText(String(value)); return; } // empty / junk: keep the last good value
    if (integer) n = Math.round(n);
    if (min !== undefined) n = Math.max(min, n);
    if (max !== undefined) n = Math.min(max, n);
    setText(String(n));
    if (n !== value) onChange(n);
  };
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id} type="number" inputMode={integer ? 'numeric' : 'decimal'} value={text} min={min} max={max}
        onFocus={() => setFocused(true)}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
      />
    </div>
  );
}

export function StringListField({ label, values, onChange, placeholder }: { label: string; values: string[]; onChange: (v: string[]) => void; placeholder?: string }) {
  return (
    <div className="field" role="group" aria-label={label}>
      <span className="field-legend">{label}</span>
      {values.map((v, i) => (
        <div className="list-row" key={i}>
          <input aria-label={`${label} — פריט ${i + 1}`} value={v} placeholder={placeholder} onChange={(e) => { const n = [...values]; n[i] = e.target.value; onChange(n); }} />
          <button type="button" className="icon-btn" aria-label={`הסרת פריט ${i + 1} מתוך ${label}`} onClick={() => onChange(values.filter((_, j) => j !== i))}>✕</button>
        </div>
      ))}
      <button type="button" className="btn btn-ghost" style={{ color: 'var(--wood-dark)', boxShadow: 'inset 0 0 0 2px var(--wood)' }} onClick={() => onChange([...values, ''])}>+ הוספה</button>
    </div>
  );
}

export function PairsListField({ label, values, onChange }: { label: string; values: { label: string; emoji: string }[]; onChange: (v: { label: string; emoji: string }[]) => void }) {
  return (
    <div className="field" role="group" aria-label={label}>
      <span className="field-legend">{label}</span>
      {values.map((v, i) => (
        <div className="list-row" key={i}>
          <input aria-label={`${label} — אימוג'י של פריט ${i + 1}`} style={{ maxWidth: 64, flex: 'none' }} value={v.emoji} placeholder="😀" onChange={(e) => { const n = [...values]; n[i] = { ...n[i], emoji: e.target.value }; onChange(n); }} />
          <input aria-label={`${label} — טקסט של פריט ${i + 1}`} value={v.label} placeholder="תווית" onChange={(e) => { const n = [...values]; n[i] = { ...n[i], label: e.target.value }; onChange(n); }} />
          <button type="button" className="icon-btn" aria-label="הסרה" onClick={() => onChange(values.filter((_, j) => j !== i))}>✕</button>
        </div>
      ))}
      <button type="button" className="btn btn-ghost" style={{ color: 'var(--wood-dark)', boxShadow: 'inset 0 0 0 2px var(--wood)' }} onClick={() => onChange([...values, { label: '', emoji: '⭐' }])}>+ הוספה</button>
    </div>
  );
}
