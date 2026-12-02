// Small presentational pieces for the admin Overview. They only draw what they are given.
import type { ReactNode } from 'react';

type IconName = 'students' | 'teachers' | 'classes' | 'check' | 'book' | 'bell' | 'clock' | 'leaf';
const PATHS: Record<IconName, ReactNode> = {
  students: <><circle cx="9" cy="8" r="3.2" /><path d="M3 20c0-3.6 2.7-6 6-6s6 2.4 6 6" /><circle cx="17.5" cy="9.5" r="2.4" /><path d="M16.5 14.2c3 .2 4.9 2.2 4.9 5.2" /></>,
  teachers: <><path d="M12 4 3 8.5 12 13l9-4.5z" /><path d="M7 11v4.5c0 1.4 2.2 2.8 5 2.8s5-1.4 5-2.8V11" /><path d="M21 9v5" /></>,
  classes: <><path d="M4 5.5C7 4 10 4 12 6c2-2 5-2 8-.5V19c-3-1.5-6-1.5-8 .5-2-2-5-2-8-.5z" /><path d="M12 6v13.5" /></>,
  check: <><circle cx="12" cy="12" r="8.5" /><path d="m8.2 12.3 2.6 2.6 5-5.4" /></>,
  book: <><path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z" /><path d="M5 17a3 3 0 0 1 3-3h11" /></>,
  bell: <><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" /><path d="M10 20.5a2.2 2.2 0 0 0 4 0" /></>,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  leaf: <><path d="M5 19C4 10 9 4.5 20 4c0 10-4.5 15-12.5 15z" /><path d="M5 19c3.5-5 7-8 11-10.5" /></>,
};

export function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {PATHS[name]}
    </svg>
  );
}

export function StatTile({ icon, label, value, sub, ring }: { icon: IconName; label: string; value: ReactNode; sub?: ReactNode; ring?: number | null }) {
  return (
    <div className="ov-tile">
      <div className="ov-tile-ico"><Icon name={icon} /></div>
      <div className="ov-tile-body">
        <div className="ov-tile-label">{label}</div>
        <div className="ov-tile-value num">{value}</div>
        {sub && <div className="ov-tile-sub">{sub}</div>}
      </div>
      {ring != null && <Ring pct={ring} />}
    </div>
  );
}

export function Ring({ pct, size = 54 }: { pct: number; size?: number }) {
  const r = 22, c = 2 * Math.PI * r, v = Math.max(0, Math.min(100, pct));
  return (
    <svg className="ov-ring" width={size} height={size} viewBox="0 0 56 56" role="img" aria-label={`${v}%`}>
      <circle cx="28" cy="28" r={r} fill="none" stroke="var(--ov-line)" strokeWidth="6" />
      <circle cx="28" cy="28" r={r} fill="none" stroke="var(--ov-green)" strokeWidth="6" strokeLinecap="round"
        strokeDasharray={`${(v / 100) * c} ${c}`} transform="rotate(-90 28 28)" />
    </svg>
  );
}

/** Vertical bars, one per week. Bars are scaled to the largest value shown. */
export function WeekBars({ data, label }: { data: { key: string; label: string; value: number }[]; label: string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="ov-bars" role="img" aria-label={label}>
      {data.map((d) => (
        <div key={d.key} className="ov-bar-col">
          <span className="ov-bar-num num">{d.value || ''}</span>
          <div className="ov-bar-track"><div className="ov-bar-fill" style={{ height: `${(d.value / max) * 100}%` }} /></div>
          <span className="ov-bar-lbl">{d.label}</span>
        </div>
      ))}
    </div>
  );
}

/** One horizontal bar split into parts (e.g. solid / some help / needs practice). */
export function StackBar({ parts }: { parts: { label: string; value: number; tone: 'green' | 'gold' | 'clay' }[] }) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  return (
    <div className="stack">
      <div className="ov-stack" role="img" aria-label={parts.map((p) => `${p.label}: ${p.value}`).join('، ')}>
        {parts.filter((p) => p.value > 0).map((p) => <div key={p.label} className={`ov-seg ov-${p.tone}`} style={{ flex: p.value }} />)}
      </div>
      <ul className="ov-legend">
        {parts.map((p) => (
          <li key={p.label}><i className={`ov-${p.tone}`} />{p.label} <b className="num">{p.value}</b>{total > 0 && <span className="muted num"> · {Math.round((p.value / total) * 100)}%</span>}</li>
        ))}
      </ul>
    </div>
  );
}

export function Section({ title, sub, icon, children, className = '' }: { title: string; sub?: string; icon?: IconName; children: ReactNode; className?: string }) {
  return (
    <section className={`ov-card ${className}`}>
      <header className="ov-card-head">
        {icon && <span className="ov-card-ico"><Icon name={icon} size={20} /></span>}
        <div><h2>{title}</h2>{sub && <p className="small muted">{sub}</p>}</div>
      </header>
      {children}
    </section>
  );
}

export function EmptyState({ icon, children }: { icon: IconName; children: ReactNode }) {
  return <div className="ov-empty"><Icon name={icon} size={28} /><p>{children}</p></div>;
}
