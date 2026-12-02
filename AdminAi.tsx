import { useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useAsync, must } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { Card, ErrorNote, Spinner } from '../../components/ui';

interface Settings { enabled: boolean; monthly_cap: number }
interface Usage { created_at: string; tokens_in: number | null; tokens_out: number | null; ok: boolean | null; model: string | null }

export function AdminAi() {
  const { t } = useI18n();
  const { profile } = useAuth();
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [cap, setCap] = useState<number | null>(null);
  const { data, error, loading, reload } = useAsync(async () => {
    const s = must(await supabase.from('ai_settings').select('enabled, monthly_cap').maybeSingle()) as Settings;
    const since = new Date(); since.setDate(1); since.setHours(0, 0, 0, 0);
    const usage = must(await supabase.from('ai_usage').select('created_at, tokens_in, tokens_out, ok, model').gte('created_at', since.toISOString()).order('created_at', { ascending: false }).limit(500)) as Usage[];
    return { s, usage };
  }, []);
  if (error) return <ErrorNote message={error} />;
  if (loading || !data) return <Spinner />;
  const update = async (patch: Partial<Settings>) => {
    setErr(null); setMsg(null);
    const { error: e } = await supabase.from('ai_settings').update({ ...patch, updated_at: new Date().toISOString() }).eq('academy_id', profile?.academy_id ?? '');
    if (e) setErr(e.message); else { setMsg(t('saved')); reload(); }
  };
  const tin = data.usage.reduce((n, u) => n + (u.tokens_in ?? 0), 0);
  const tout = data.usage.reduce((n, u) => n + (u.tokens_out ?? 0), 0);
  const c = cap ?? data.s.monthly_cap;
  return (
    <div className="stack-lg" style={{ maxWidth: 720 }}>
      <h1>{t('ai.title')}</h1>
      <p className="muted">{t('ai.help')}</p>
      {err && <ErrorNote message={err} />}
      {msg && <p className="note note-ok" role="status">{msg}</p>}
      <Card title={t('ai.switch')}>
        <label className="row" style={{ gap: 10 }}>
          <input type="checkbox" style={{ width: 24, minHeight: 24 }} checked={data.s.enabled} onChange={(e) => update({ enabled: e.target.checked })} />
          <strong>{data.s.enabled ? t('ai.on') : t('ai.off')}</strong>
        </label>
        <p className="small muted">{t('ai.keyNote')}</p>
        <div className="inline-form">
          <div className="field"><label htmlFor="cap">{t('ai.cap')}</label><input id="cap" type="number" min={0} max={10000} value={c} onChange={(e) => setCap(Number(e.target.value))} /></div>
          <button type="button" className="btn" onClick={() => update({ monthly_cap: Math.max(0, Math.min(10000, Math.round(c))) })}>{t('save')}</button>
        </div>
      </Card>
      <Card title={t('ai.usage')}>
        <div className="item-grid">
          <div><div className="label-like">{t('ai.calls')}</div><strong>{data.usage.length} / {data.s.monthly_cap}</strong></div>
          <div><div className="label-like">{t('ai.tokensIn')}</div><strong>{tin.toLocaleString('en')}</strong></div>
          <div><div className="label-like">{t('ai.tokensOut')}</div><strong>{tout.toLocaleString('en')}</strong></div>
          <div><div className="label-like">{t('ai.failed')}</div><strong>{data.usage.filter((u) => u.ok === false).length}</strong></div>
        </div>
        <p className="small muted">{t('ai.costNote')}</p>
      </Card>
    </div>
  );
}
