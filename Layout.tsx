import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { useI18n } from '../lib/i18n';
import type { StrKey } from '../lib/strings';
import { Link } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { loadOverview, daysUntil, endDate, type AcademyOverview } from '../lib/academy';

const NAV: Record<string, { to: string; label: StrKey; end?: boolean }[]> = {
  parent: [{ to: '/parent', label: 'nav.children', end: true }],
  teacher: [{ to: '/teacher', label: 'nav.students', end: true }],
  admin: [
    { to: '/admin', label: 'nav.overview', end: true },
    { to: '/admin/users', label: 'nav.users' },
    { to: '/admin/students', label: 'nav.students' },
    { to: '/admin/classes', label: 'nav.classes' },
    { to: '/admin/academy', label: 'nav.academy' },
    { to: '/admin/ai', label: 'nav.ai' },
  ],
};

export function LangToggle({ className = '' }: { className?: string }) {
  const { lang, setLang } = useI18n();
  return (
    <button type="button" className={`btn btn-quiet ${className}`} onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')} lang={lang === 'ar' ? 'en' : 'ar'}>
      {lang === 'ar' ? 'English' : 'العربية'}
    </button>
  );
}

/** Calm, specific notice about the subscription. Only administrators see trial/grace; teachers see only a paused state. */
function SubscriptionBanner() {
  const { profile } = useAuth();
  const { t } = useI18n();
  const [o, setO] = useState<AcademyOverview | null>(null);
  const role = profile?.role;
  useEffect(() => {
    if (role !== 'admin' && role !== 'teacher') return;
    let live = true;
    loadOverview().then((x) => { if (live) setO(x); }).catch(() => { /* a missing banner must never break a page */ });
    return () => { live = false; };
  }, [role]);
  if (!o) return null;
  const left = daysUntil(endDate(o));
  if (o.state === 'locked') return <div className="note note-warn sub-banner" role="status">{role === 'admin' ? t('sub.locked') : t('sub.lockedTeacher')} {role === 'admin' && <Link to="/admin/academy">{t('sub.manage')}</Link>}</div>;
  if (role !== 'admin') return null;
  if (o.state === 'grace') return <div className="note note-warn sub-banner" role="status">{t('sub.grace')} <Link to="/admin/academy">{t('sub.manage')}</Link></div>;
  if (o.state === 'trial' && left !== null && left >= 0 && left <= 14) return <div className="note sub-banner" role="status">{t('sub.trialSoon', { n: left })} <Link to="/admin/academy">{t('sub.manage')}</Link></div>;
  return null;
}

export function Layout() {
  const { profile, signOut, isPlatform } = useAuth();
  const { t } = useI18n();
  const nav = useNavigate();
  const items = [...(NAV[profile?.role ?? ''] ?? []), ...(isPlatform ? [{ to: '/platform', label: 'nav.platform' as StrKey, end: false }] : [])];
  return (
    <div className="shell">
      <header className="topbar no-print">
        <div className="topbar-in">
          <div className="brand" lang="ar">رحلتي مع القرآن</div>
          <nav className="nav" aria-label={t('nav.main')}>
            {items.map((i) => <NavLink key={i.to} to={i.to} end={i.end}>{t(i.label)}</NavLink>)}
          </nav>
          <div className="topbar-end">
            <span className="who small">{profile?.full_name}</span>
            <LangToggle />
            <button type="button" className="btn btn-quiet" onClick={async () => { await signOut(); nav('/login'); }}>{t('signout')}</button>
          </div>
        </div>
      </header>
      <main className="page"><SubscriptionBanner /><Outlet /></main>
    </div>
  );
}
