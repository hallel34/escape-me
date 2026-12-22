import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './icons';
import { onSettings, setSetting, settings } from '../lib/settings';
import type { Settings } from '../lib/settings';
import { isMuted, setMuted, sfx } from '../lib/sfx';

/** Focus moves into the dialog, Tab stays inside, Escape closes, focus returns to the opener. */
export function useDialog(onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const box = ref.current;
    const items = () => [...(box?.querySelectorAll<HTMLElement>('button:not(:disabled),input,a[href],[tabindex="0"]') ?? [])];
    (box?.querySelector<HTMLElement>('[data-autofocus]') ?? items()[0])?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); close.current(); return; }
      if (e.key !== 'Tab') return;
      const l = items(); if (!l.length) return;
      const first = l[0]; const last = l[l.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('keydown', key, true); before?.focus?.({ preventScroll: true }); };
  }, []);
  return ref;
}

export function Sheet({ title, onClose, children, testId }: { title: string; onClose: () => void; children: React.ReactNode; testId?: string }) {
  const ref = useDialog(onClose);
  return createPortal(
    <div className="ui-scrim" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="ui-sheet" role="dialog" aria-modal="true" aria-label={title} data-testid={testId} ref={ref}>
        <header><h2>{title}</h2><button type="button" className="ui-icon" aria-label="סגירה" onClick={onClose}><Icon name="close" /></button></header>
        <div className="ui-sheet-body">{children}</div>
      </div>
    </div>, document.body);
}

const ROWS: { k: keyof Settings; title: string; text: string }[] = [
  { k: 'music', title: 'אווירת רקע', text: 'צליל שקט בחדרי הבריחה' },
  { k: 'haptics', title: 'רטט', text: 'בטלפונים שתומכים בזה' },
  { k: 'calm', title: 'פחות תנועה', text: 'בלי אנימציות, קונפטי וניצוצות' },
  { k: 'bigText', title: 'טקסט גדול', text: 'מגדיל את הטקסטים במשחק' },
];
export function SettingsSheet({ onClose }: { onClose: () => void }) {
  const [s, setS] = useState(settings()); const [snd, setSnd] = useState(!isMuted());
  useEffect(() => onSettings(setS), []);
  return (
    <Sheet title="הגדרות" onClose={onClose} testId="settings">
      <label className="ui-row"><span><b>צלילים</b><small>תשובות, מטבעות וניצחונות</small></span><span className="switch"><input type="checkbox" data-testid="set-sound" checked={snd} onChange={(e) => { setMuted(!e.target.checked); setSnd(e.target.checked); }} /><span /></span></label>
      {ROWS.map((r) => (
        <label className="ui-row" key={r.k}><span><b>{r.title}</b><small>{r.text}</small></span><span className="switch"><input type="checkbox" data-testid={`set-${r.k}`} checked={s[r.k]} onChange={(e) => { setSetting(r.k, e.target.checked); sfx.tick(); }} /><span /></span></label>
      ))}
    </Sheet>
  );
}
export function SettingsButton({ className = 'ui-icon' }: { className?: string }) {
  const [open, setOpen] = useState(false);
  return <><button type="button" className={className} aria-label="הגדרות" data-testid="open-settings" onClick={() => setOpen(true)}><Icon name="gear" /></button>{open ? <SettingsSheet onClose={() => setOpen(false)} /> : null}</>;
}
