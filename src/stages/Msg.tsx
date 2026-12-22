import { Icon } from '../ui/icons';

/** The one answer line every puzzle uses: what happened and what to try next. `n` re-plays the entrance when the same text repeats. */
export function Msg({ kind, n, children }: { kind: 'good' | 'bad' | 'info'; n?: number; children: React.ReactNode }) {
  return (
    <div key={n} className={`st-msg ${kind} pop-in`} role={kind === 'bad' ? 'alert' : 'status'}>
      <Icon name={kind === 'good' ? 'check' : kind === 'bad' ? 'undo' : 'bulb'} size={19} /> <span>{children}</span>
    </div>
  );
}
