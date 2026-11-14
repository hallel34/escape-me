import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { DRAFT_KEY, LEGACY_KEY } from '../store';

/**
 * v10 (QA-03): a crashing component must never leave a white screen.
 * Shows what happened, lets the user go back home, and offers the saved work
 * as a file — nothing is deleted here.
 */
export default class ErrorBoundary extends Component<{ children: ReactNode; onReset: () => void }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error): { error: Error } { return { error }; }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[EscapeMe] screen crashed', error, info.componentStack);
  }

  private downloadBackup = (): void => {
    let raw: string | null = null;
    try { raw = localStorage.getItem(DRAFT_KEY) ?? localStorage.getItem(LEGACY_KEY); } catch { /* storage blocked */ }
    if (!raw) return;
    const url = URL.createObjectURL(new Blob([raw], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = 'escapeme-backup.json'; a.click();
    URL.revokeObjectURL(url);
  };

  render(): ReactNode {
    if (!this.state.error) return this.props.children;
    return (
      <div className="card" role="alert" data-testid="error-boundary" style={{ marginTop: 24 }}>
        <h2 className="section-title">משהו השתבש במסך הזה 😕</h2>
        <p>המשחק נתקל בשגיאה ולא יכול להמשיך מכאן. העבודה השמורה שלכם לא נמחקה.</p>
        <p className="muted" dir="ltr" style={{ textAlign: 'left', wordBreak: 'break-word' }}>{this.state.error.message}</p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <button type="button" className="btn btn-teal btn-big" onClick={() => { this.setState({ error: null }); this.props.onReset(); }}>🏠 חזרה למסך הבית</button>
          <button type="button" className="btn btn-green" onClick={this.downloadBackup}>⬇ הורדת גיבוי של הטיוטה</button>
        </div>
      </div>
    );
  }
}
