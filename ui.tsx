import type { ReactNode } from 'react';
import { useI18n } from '../lib/i18n';
import { errorKey } from '../lib/errors';

export function Spinner() {
  const { t } = useI18n();
  return <div className="state" role="status">{t('loading')}</div>;
}

export function ErrorNote({ message }: { message: string }) {
  const { t } = useI18n();
  const k = errorKey(message);
  return <div className="note note-error" role="alert"><strong>{t('error')}</strong> {k ? t(k) : message}</div>;
}

export function SampleTag({ show }: { show?: boolean }) {
  const { t } = useI18n();
  return show ? <span className="chip chip-sample">{t('sample')}</span> : null;
}

export function Card({ title, aside, children, className = '' }: { title?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card ${className}`}>
      {(title || aside) && (
        <header className="card-head">
          {title && <h2>{title}</h2>}
          {aside && <div className="muted small">{aside}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

export function Bar({ pct, tone = 'teal' }: { pct: number; tone?: 'teal' | 'gold' | 'mint' }) {
  const v = Math.max(0, Math.min(100, pct));
  return (
    <div className={`bar bar-${tone}`} role="progressbar" aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100}>
      <div style={{ width: `${v}%` }} />
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}

/** A group of toggle buttons where exactly one (or none) is chosen. */
export function Segmented<T extends string | number>({ value, options, onChange, label }: {
  value: T | null; options: { value: T; label: string }[]; onChange: (v: T | null) => void; label: string;
}) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" className={value === o.value ? 'on' : ''} aria-pressed={value === o.value}
          onClick={() => onChange(value === o.value ? null : o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

export function Avatar({ kind, size = 56 }: { kind: string; size?: number }) {
  const common = { width: size, height: size, viewBox: '0 0 56 56', 'aria-hidden': true } as const;
  return (
    <svg {...common}>
      <circle cx="28" cy="28" r="28" fill="#F3C34F" />
      {kind === 'moon' && <path d="M35 12a17 17 0 1 0 9 24A14 14 0 0 1 35 12z" fill="#0D4A42" />}
      {kind === 'crescent' && <><path d="M33 13a16 16 0 1 0 0 30a12 12 0 0 1 0-30z" fill="#0D4A42" /><path d="M40 20l1.6 4.2 4.2 1.6-4.2 1.6L40 31.6l-1.6-4.2-4.2-1.6 4.2-1.6z" fill="#0D4A42" /></>}
      {kind === 'book' && <><path d="M12 17c6-3 12-3 16 1v26c-4-4-10-4-16-1z" fill="#0D4A42" /><path d="M44 17c-6-3-12-3-16 1v26c4-4 10-4 16-1z" fill="#14574E" /></>}
      {kind === 'lantern' && <><rect x="21" y="18" width="14" height="24" rx="5" fill="#0D4A42" /><rect x="24" y="12" width="8" height="6" rx="2" fill="#0D4A42" /><rect x="24" y="42" width="8" height="5" rx="2" fill="#0D4A42" /><rect x="26" y="24" width="4" height="12" rx="2" fill="#F3C34F" /></>}
      {kind === 'leaf' && <path d="M16 40C14 24 24 14 42 14c0 18-8 28-22 28z M16 40c6-8 12-14 20-20" fill="#0D4A42" stroke="#F3C34F" strokeWidth="1.5" />}
      {(kind === 'star' || !['moon', 'crescent', 'book', 'lantern', 'leaf'].includes(kind)) &&
        <path d="M28 10l5.6 12 13.2 1.6-9.7 9.2 2.6 13L28 39.2 16.3 45.8l2.6-13-9.7-9.2L22.4 22z" fill="#0D4A42" />}
    </svg>
  );
}

/** A card whose body can be folded away. Open by default on wide screens, closed on phones, so the first screen stays short. */
export function Fold({ title, aside, children, className = '' }: { title: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
  const wide = typeof window !== 'undefined' && window.matchMedia?.('(min-width: 900px)').matches;
  return (
    <details className={`card fold ${className}`} open={wide}>
      <summary><span className="fold-t">{title}</span>{aside != null && <span className="small muted">{aside}</span>}</summary>
      <div className="fold-b">{children}</div>
    </details>
  );
}
