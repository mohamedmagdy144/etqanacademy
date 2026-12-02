import { useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useAsync, must } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { loadOverview, endDate, daysUntil } from '../../lib/academy';
import { Bar, Card, ErrorNote, Spinner } from '../../components/ui';
import { fmtDate } from '../../lib/dates';

export function AdminAcademy() {
  const { t, lang } = useI18n();
  const { profile } = useAuth();
  const [name, setName] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const { data, error, loading, reload } = useAsync(async () => {
    const o = await loadOverview();
    const code = must(await supabase.rpc('academy_join_code')) as string | null;
    const plans = must(await supabase.from('plans').select('code, name_ar, name_en, student_limit, price_egp, sort').order('sort')) as { code: string; name_ar: string; name_en: string; student_limit: number; price_egp: number }[];
    return { o, code, plans };
  }, []);
  if (error) return <ErrorNote message={error} />;
  if (loading || !data || !data.o) return <Spinner />;
  const { o, code, plans } = data;
  const plan = plans.find((p) => p.code === o.plan);
  const pct = Math.min(100, Math.round((o.students_active / Math.max(1, o.student_limit)) * 100));
  const end = endDate(o);
  const left = daysUntil(end);
  const link = code ? `${window.location.origin}/signup?code=${code}` : '';
  const flash = (m: string) => { setMsg(m); window.setTimeout(() => setMsg(null), 2500); };
  const copy = async (text: string) => { try { await navigator.clipboard.writeText(text); flash(t('ac.copied')); } catch { setErr('Copy is not available in this browser.'); } };
  const saveName = async () => {
    setErr(null);
    const { error: e } = await supabase.from('academies').update({ name: (name ?? o.name).trim() }).eq('id', profile?.academy_id ?? o.id);
    if (e) setErr(e.message); else { flash(t('saved')); setName(null); reload(); }
  };
  const regen = async () => {
    if (!window.confirm(t('ac.regenConfirm'))) return;
    setErr(null);
    const { error: e } = await supabase.rpc('admin_regenerate_join_code');
    if (e) setErr(e.message); else { flash(t('saved')); reload(); }
  };
  return (
    <div className="stack-lg" style={{ maxWidth: 760 }}>
      <h1>{t('ac.title')}</h1>
      <p className="muted">{t('ac.help')}</p>
      {err && <ErrorNote message={err} />}
      {msg && <p className="note note-ok" role="status">{msg}</p>}

      <Card title={t('ac.name')}>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <input aria-label={t('ac.name')} style={{ flex: 1, minWidth: 200 }} value={name ?? o.name} onChange={(e) => setName(e.target.value)} />
          <button className="btn" disabled={name === null || !name.trim()} onClick={saveName}>{t('ac.saveName')}</button>
        </div>
      </Card>

      <Card title={t('ac.plan')} aside={<span className={`chip state-${o.state}`}>{t(`ac.state.${o.state}` as 'ac.state.trial')}</span>}>
        <div className="stat-grid">
          <div><div className="muted small">{t('ac.plan')}</div><div className="big" style={{ fontSize: 22 }}>{lang === 'ar' ? o.plan_name_ar : o.plan_name_en}</div></div>
          {plan && <div><div className="muted small">{t('ac.price')}</div><div className="big" style={{ fontSize: 22 }}>{plan.price_egp} <small>{t('ac.perMonth')}</small></div></div>}
          {end && <div><div className="muted small">{o.status === 'trial' ? t('ac.trialEnds') : t('ac.periodEnd')}</div>
            <div className="big" style={{ fontSize: 22 }}>{fmtDate(end, lang)}{left !== null && left >= 0 && left <= 30 ? <small> ({left} {t('days')})</small> : null}</div></div>}
        </div>
        <h3 style={{ marginTop: 16 }}>{t('ac.students')}: {o.students_active} {t('of')} {o.student_limit}</h3>
        <Bar pct={pct} tone={pct >= 90 ? 'gold' : 'teal'} />
        <p className="small muted">{t('ac.limitNote')}</p>
        <div className="stat-grid">
          <div><div className="muted small">{t('ac.teachers')}</div><div className="big" style={{ fontSize: 22 }}>{o.teachers}</div></div>
          <div><div className="muted small">{t('ac.parents')}</div><div className="big" style={{ fontSize: 22 }}>{o.parents}</div></div>
        </div>
        <p className="small muted">{t('ac.changePlan')}</p>
      </Card>

      <Card title={t('ac.code')}>
        <p className="muted">{t('ac.codeHelp')}</p>
        <div className="note" style={{ fontSize: 22, letterSpacing: 2, textAlign: 'center' }} dir="ltr" data-testid="join-code">{code}</div>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button className="btn" onClick={() => code && copy(code)}>{t('ac.copy')}</button>
          <button className="btn btn-line" onClick={() => copy(link)}>{t('ac.copyLink')}</button>
          <button className="btn btn-quiet" onClick={regen}>{t('ac.regen')}</button>
        </div>
      </Card>
    </div>
  );
}
