import { useState, type FormEvent } from 'react';
import { supabase } from '../../lib/supabase';
import { useAsync, must } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { Card, Empty, ErrorNote, Spinner } from '../../components/ui';
import type { Plan, AcademyState } from '../../lib/academy';
import type { StrKey } from '../../lib/strings';

interface Row {
  id: string; name: string; plan_code: string; status: string; state: AcademyState; trial_ends_at: string | null;
  current_period_end: string | null; student_limit: number; students_active: number; teachers: number; parents: number;
}
const STATUSES: [string, StrKey][] = [['trial', 'pl.statusTrial'], ['active', 'pl.statusActive'], ['suspended', 'pl.statusSuspended'], ['cancelled', 'pl.statusCancelled']];

function Edit({ row, plans, onDone }: { row: Row; plans: Plan[]; onDone: () => void }) {
  const { t, lang } = useI18n();
  const [plan, setPlan] = useState(row.plan_code);
  const [status, setStatus] = useState(row.status);
  const [trial, setTrial] = useState(row.trial_ends_at ?? '');
  const [period, setPeriod] = useState(row.current_period_end ?? '');
  const [limit, setLimit] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const save = async (e: FormEvent) => {
    e.preventDefault(); setErr(null);
    const { error } = await supabase.rpc('platform_set_subscription', {
      p_academy: row.id, p_plan: plan, p_status: status, p_trial_ends: trial || null, p_period_end: period || null, p_limit_override: limit ? Number(limit) : null,
    });
    if (error) setErr(error.message); else onDone();
  };
  return (
    <form className="edit-panel stack" onSubmit={save}>
      {err && <ErrorNote message={err} />}
      <div className="field"><label>{t('ac.plan')}</label>
        <select value={plan} onChange={(e) => setPlan(e.target.value)}>{plans.map((p) => <option key={p.code} value={p.code}>{lang === 'ar' ? p.name_ar : p.name_en} ({t('ac.upTo', { n: p.student_limit })})</option>)}</select></div>
      <div className="field"><label>{t('ac.status')}</label>
        <select value={status} onChange={(e) => setStatus(e.target.value)}>{STATUSES.map(([v, k]) => <option key={v} value={v}>{t(k)}</option>)}</select></div>
      <div className="field"><label>{t('pl.trialEnds')}</label><input type="date" dir="ltr" value={trial} onChange={(e) => setTrial(e.target.value)} /></div>
      <div className="field"><label>{t('pl.periodEnd')}</label><input type="date" dir="ltr" value={period} onChange={(e) => setPeriod(e.target.value)} /></div>
      <div className="field"><label>{t('pl.override')}</label><input type="number" min={1} dir="ltr" value={limit} onChange={(e) => setLimit(e.target.value)} /></div>
      <button className="btn">{t('pl.save')}</button>
    </form>
  );
}

export function Platform() {
  const { t, lang } = useI18n();
  const [open, setOpen] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [plan, setPlan] = useState('basic');
  const [days, setDays] = useState('30');
  const [created, setCreated] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [acad, setAcad] = useState('');
  const [role, setRole] = useState('admin');
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const { data, error, loading, reload } = useAsync(async () => {
    const rows = must(await supabase.rpc('platform_academies')) as Row[];
    const plans = must(await supabase.from('plans').select('code, name_ar, name_en, student_limit, price_egp, sort').order('sort')) as Plan[];
    return { rows, plans };
  }, []);
  if (error) return <ErrorNote message={error} />;
  if (loading || !data) return <Spinner />;
  const create = async (e: FormEvent) => {
    e.preventDefault(); setErr(null); setCreated(null);
    const { data: r, error: x } = await supabase.rpc('platform_create_academy', { p_name: name, p_plan: plan, p_trial_days: Number(days) });
    if (x) return setErr(x.message);
    setCreated((r as { join_code: string }).join_code); setName(''); reload();
  };
  const assign = async (e: FormEvent) => {
    e.preventDefault(); setErr(null); setOk(null);
    const { error: x } = await supabase.rpc('platform_assign_user', { p_email: email.trim(), p_academy: acad, p_role: role });
    if (x) setErr(x.message); else { setOk(t('pl.assigned')); setEmail(''); }
  };
  return (
    <div className="stack-lg" style={{ maxWidth: 820 }}>
      <h1>{t('pl.title')}</h1>
      <p className="muted">{t('pl.help')}</p>
      {err && <ErrorNote message={err} />}
      {data.rows.length === 0 ? <Empty>{t('pl.none')}</Empty> : (
        <div className="items">
          {data.rows.map((r) => (
            <div className="item" key={r.id}>
              <div className="item-main">
                <strong>{r.name}</strong>
                <span className="small muted">{data.plans.find((p) => p.code === r.plan_code)?.[lang === 'ar' ? 'name_ar' : 'name_en']} · {t('pl.ofLimit', { a: r.students_active, b: r.student_limit })} · {t('ac.teachers')} {r.teachers} · {t('ac.parents')} {r.parents}</span>
                <span className={`chip state-${r.state}`}>{t(`ac.state.${r.state}` as 'ac.state.trial')}</span>
              </div>
              <button className="btn btn-line" onClick={() => setOpen(open === r.id ? null : r.id)}>{t('pl.edit')}</button>
              {open === r.id && <Edit row={r} plans={data.plans} onDone={() => { setOpen(null); reload(); }} />}
            </div>
          ))}
        </div>
      )}
      <Card title={t('pl.create')}>
        <form className="stack" onSubmit={create}>
          <div className="field"><label htmlFor="pn">{t('ac.name')}</label><input id="pn" required value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div className="field"><label htmlFor="pp">{t('ac.plan')}</label>
            <select id="pp" value={plan} onChange={(e) => setPlan(e.target.value)}>{data.plans.map((p) => <option key={p.code} value={p.code}>{lang === 'ar' ? p.name_ar : p.name_en}</option>)}</select></div>
          <div className="field"><label htmlFor="pd">{t('pl.trialDays')}</label><input id="pd" type="number" min={0} max={365} dir="ltr" value={days} onChange={(e) => setDays(e.target.value)} /></div>
          <button className="btn">{t('pl.createBtn')}</button>
          {created && <p className="note note-ok" role="status">{t('pl.created')} <strong dir="ltr">{created}</strong></p>}
        </form>
      </Card>
      <Card title={t('pl.assign')}>
        <p className="small muted">{t('pl.assignHelp')}</p>
        <form className="stack" onSubmit={assign}>
          <div className="field"><label htmlFor="ae">{t('pl.email')}</label><input id="ae" type="email" required dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
          <div className="field"><label htmlFor="aa">{t('ac.name')}</label>
            <select id="aa" required value={acad} onChange={(e) => setAcad(e.target.value)}><option value="">—</option>{data.rows.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></div>
          <div className="field"><label htmlFor="ar">{t('pl.role')}</label>
            <select id="ar" value={role} onChange={(e) => setRole(e.target.value)}><option value="admin">{t('users.role.admin')}</option><option value="teacher">{t('users.role.teacher')}</option><option value="parent">{t('users.role.parent')}</option></select></div>
          <button className="btn">{t('pl.assignBtn')}</button>
          {ok && <p className="note note-ok" role="status">{ok}</p>}
        </form>
      </Card>
    </div>
  );
}
